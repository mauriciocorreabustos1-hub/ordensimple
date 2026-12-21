"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { dateKeyToInstant, zonedTimeToUtc } from "@/lib/dates"
import { canUseFeature } from "@/lib/plans"
import { lineTotal, roundQuantity, SALE_UNIT_INFO, saleUnitOf, validQuantity } from "@/lib/units"
import { idSchema, purchaseOrderSchema, receiveOrderSchema, type PurchaseOrderInput, type ReceiveOrderInput } from "@/lib/validations"
import { recordPriceChange } from "@/server/price-history"
import { purchaseCategory, resolveSupplier } from "@/server/purchases"
import { addLot, lotDate } from "@/server/lots"
import { assertCan, requireBusiness, type BusinessContext } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const NOT_FOUND = { ok: false as const, message: "Pedido no encontrado. Recarga la página." }
const CLOSED = { ok: false as const, message: "Ese pedido ya cambió. Recarga la página." }

/** Permiso y plan: los pedidos son parte de Proveedores (Pro). */
function gate(ctx: BusinessContext): ActionResult<never> | null {
  assertCan(ctx, "suppliers:manage")
  return canUseFeature(ctx.business.plan, "suppliers") ? null : { ok: false, message: "Los pedidos a proveedores son parte del plan Pro." }
}

const noon = (key: string, timezone: string) => {
  const [y, m, d] = key.split("-").map(Number)
  return zonedTimeToUtc(y, m, d, timezone, 12)
}

/** Crea un pedido o cambia uno del que todavía no llega nada. */
export async function savePurchaseOrder(input: PurchaseOrderInput, id?: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = purchaseOrderSchema.safeParse(input)
  if (!parsed.success) return { ...validationError(parsed.error), message: parsed.error.issues[0]?.message ?? "Revisa el pedido." }
  if (id !== undefined && !idSchema.safeParse(id).success) return NOT_FOUND
  const d = parsed.data
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const ids = [...new Set(d.items.map((i) => i.productId).filter((x): x is string => Boolean(x)))]
    const products = await db.product.findMany({
      where: { businessId: ctx.businessId, isService: false, id: { in: ids } },
      select: { id: true, name: true, saleUnit: true, _count: { select: { comboItems: true } } },
    })
    if (products.length !== ids.length) return { ok: false, message: "Uno de los productos ya no existe. Recarga la página." }
    const byId = new Map(products.map((p) => [p.id, p]))
    for (const i of d.items) {
      const p = i.productId ? byId.get(i.productId) : undefined
      if (p?._count.comboItems) return { ok: false, message: `“${p.name}” es un combo: pide los productos que trae.` }
      if (p && !validQuantity(i.quantity, p.saleUnit)) return { ok: false, message: `La cantidad de “${p.name}” va en ${SALE_UNIT_INFO[saleUnitOf(p.saleUnit)].finest}.` }
    }
    const supplierId = await resolveSupplier(ctx.businessId, d.supplierName)
    const items = d.items.map((i) => ({
      productId: i.productId ?? null,
      description: i.description,
      unit: i.productId ? saleUnitOf(byId.get(i.productId)!.saleUnit) : "u",
      quantity: i.quantity,
      unitCost: i.unitCost,
    }))
    const data = {
      supplierId,
      note: d.note ?? null,
      expectedAt: d.expectedAt ? noon(d.expectedAt, ctx.timezone) : null,
      total: items.reduce((s, i) => s + lineTotal(i.quantity, i.unitCost), 0),
    }
    const saved = await db.$transaction(async (tx) => {
      // De a uno por negocio, para que dos pedidos a la vez no tomen el mismo número.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pedidos:${ctx.businessId}`}))`
      if (id) {
        const { count } = await tx.purchaseOrder.updateMany({ where: { id, businessId: ctx.businessId, status: { in: ["DRAFT", "SENT"] } }, data })
        if (count !== 1) return false
        await tx.purchaseOrderItem.deleteMany({ where: { orderId: id } })
        await tx.purchaseOrderItem.createMany({ data: items.map((i) => ({ ...i, orderId: id })) })
        return true
      }
      const last = await tx.purchaseOrder.aggregate({ where: { businessId: ctx.businessId }, _max: { number: true } })
      await tx.purchaseOrder.create({
        data: { ...data, businessId: ctx.businessId, number: (last._max.number ?? 0) + 1, createdById: ctx.user.id, items: { create: items } },
      })
      return true
    })
    if (!saved) return CLOSED
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: id ? "Pedido actualizado" : "Pedido guardado" }
}

/**
 * Marca un pedido como enviado, lo anula (si no ha llegado nada) o lo da por terminado (si llegó una parte y el resto
 * no va a llegar).
 */
export async function setOrderStatus(id: string, status: "SENT" | "CANCELLED" | "RECEIVED"): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success || !["SENT", "CANCELLED", "RECEIVED"].includes(status)) return NOT_FOUND
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const from = status === "RECEIVED" ? (["PARTIAL"] as const) : status === "SENT" ? (["DRAFT"] as const) : (["DRAFT", "SENT"] as const)
    const { count } = await db.purchaseOrder.updateMany({ where: { id, businessId: ctx.businessId, status: { in: [...from] } }, data: { status } })
    if (!count) return CLOSED
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: status === "SENT" ? "Pedido marcado como enviado" : status === "RECEIVED" ? "Pedido terminado" : "Pedido anulado" }
}

/**
 * Llegó el pedido, completo o una parte: sube el stock de lo que llegó, deja el costo nuevo en cada producto (con su
 * historial) y anota la compra como gasto o pago pendiente. Todo junto: o se guarda completo o no se guarda nada.
 */
export async function receivePurchaseOrder(id: string, input: ReceiveOrderInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = receiveOrderSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  const d = parsed.data
  if (d.payment === "PENDING" && !d.dueDate) return { ok: false, message: "Indica hasta cuándo tienes para pagar.", fieldErrors: { dueDate: ["Falta la fecha"] } }
  const got = new Map(d.items.map((i) => [i.id, i]))
  let finished = false
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const categoryId = d.payment === "PAID" ? await purchaseCategory(ctx.businessId) : null
    const failure = await db.$transaction(
      async (tx): Promise<string | null> => {
        // Bloquea el pedido: dos entregas a la vez se anotan de a una, y un doble toque se detecta.
        await tx.$queryRaw`SELECT "id" FROM "purchase_order" WHERE "id" = ${id} AND "businessId" = ${ctx.businessId} FOR UPDATE`
        const order = await tx.purchaseOrder.findFirst({
          where: { id, businessId: ctx.businessId },
          include: {
            items: {
              include: {
                product: { select: { id: true, businessId: true, cost: true, price: true, trackStock: true, saleUnit: true, _count: { select: { comboItems: true } } } },
              },
            },
          },
        })
        if (!order) return NOT_FOUND.message
        if (order.status === "RECEIVED" || order.status === "CANCELLED") return CLOSED.message
        if (got.size !== order.items.length || order.items.some((i) => !got.has(i.id))) return CLOSED.message
        for (const i of order.items) {
          const g = got.get(i.id)!
          if (g.received > 0 && !validQuantity(g.received, i.product?.saleUnit ?? i.unit)) return `Revisa cuánto llegó de “${i.description}”.`
        }
        if (!order.items.some((i) => got.get(i.id)!.received > 0)) return "Anota cuánto llegó de al menos un producto."
        const total = order.items.reduce((s, i) => s + lineTotal(got.get(i.id)!.received, got.get(i.id)!.unitCost), 0)
        if (total <= 0 && d.payment !== "NONE") return "Anota lo que costó cada producto, o elige “Ya lo anoté”."

        const now = new Date()
        const description = `Pedido N° ${order.number}`
        finished = d.close || order.items.every((i) => (i.received ?? 0) + got.get(i.id)!.received + 1e-9 >= i.quantity)
        await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: finished ? "RECEIVED" : "PARTIAL", receivedAt: now } })
        for (const i of order.items) {
          const g = got.get(i.id)!
          if (g.received <= 0) continue
          await tx.purchaseOrderItem.update({ where: { id: i.id }, data: { received: roundQuantity((i.received ?? 0) + g.received, i.unit), unitCost: g.unitCost } })
          const p = i.product
          if (!p || p.businessId !== ctx.businessId || p._count.comboItems) continue
          const cost = d.updateCosts && g.unitCost > 0 ? g.unitCost : p.cost
          await tx.product.update({ where: { id: p.id }, data: { cost, ...(p.trackStock ? { stock: { increment: g.received } } : {}) } })
          await recordPriceChange(tx, ctx.businessId, p, { cost, price: p.price }, "Compra", { detail: description, userId: ctx.user.id })
          if (p.trackStock) {
            if (g.expiresAt) await addLot(tx, ctx.businessId, p.id, { quantity: g.received, expiresAt: lotDate(g.expiresAt, ctx.timezone), code: g.lotCode })
            await tx.inventoryMovement.create({
              data: { businessId: ctx.businessId, productId: p.id, type: "IN", quantity: g.received, unitCost: g.unitCost, reason: description, createdById: ctx.user.id },
            })
          }
        }
        // Lo que se paga es lo que llegó en esta entrega, no el pedido completo.
        const hasInvoice = d.hasInvoice && ctx.settings.chargesVat
        const invoiceDate = hasInvoice ? (d.invoiceDate ? dateKeyToInstant(d.invoiceDate, ctx.timezone) : now) : null
        const purchase = { businessId: ctx.businessId, description, amount: total, supplierId: order.supplierId, hasInvoice, createdById: ctx.user.id }
        if (d.payment === "PAID") await tx.expense.create({ data: { ...purchase, date: invoiceDate ?? now, paidAt: now, categoryId } })
        if (d.payment === "PENDING") await tx.payable.create({ data: { ...purchase, dueDate: noon(d.dueDate!, ctx.timezone), invoiceDate } })
        return null
      },
      { timeout: 20_000 },
    )
    if (failure) return { ok: false, message: failure }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  const what = finished ? "Pedido recibido" : "Entrega anotada, falta el resto"
  return { ok: true, message: `${what}. Stock al día${d.payment === "PAID" ? " y gasto anotado" : d.payment === "PENDING" ? " y pago pendiente anotado" : ""}.` }
}
