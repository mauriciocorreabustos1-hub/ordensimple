"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { canUseFeature } from "@/lib/plans"
import { can } from "@/lib/roles"
import { transform } from "@/lib/transformation"
import { formatQuantity } from "@/lib/units"
import { idSchema, transformationSchema, type TransformationInput } from "@/lib/validations"
import { recordPriceChange } from "@/server/price-history"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

type SavedOutput = { productId: string; name: string; unit: string; quantity: number; unitCost: number; costBefore: number }

/**
 * Convierte un producto en otros (despiece, porcionado, envasado): baja el stock del origen, sube el de lo obtenido y
 * reparte el costo. La merma no se anota como pérdida aparte: ya queda dentro del costo de lo que sí se obtuvo.
 */
export async function createTransformation(input: TransformationInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = transformationSchema.safeParse(input)
  if (!parsed.success) return { ...validationError(parsed.error), message: parsed.error.issues[0]?.message ?? "Revisa los datos." }
  const d = parsed.data
  let summary = ""
  try {
    assertCan(ctx, "inventory:manage")
    if (!canUseFeature(ctx.business.plan, "waste")) return { ok: false, message: "Transformar productos es parte del plan Pro." }
    const ids = [d.sourceId, ...d.outputs.map((o) => o.productId)]
    if (new Set(ids).size !== ids.length) return { ok: false, message: "Hay un producto repetido." }
    const products = await db.product.findMany({
      where: { businessId: ctx.businessId, isService: false, id: { in: ids } },
      select: { id: true, name: true, cost: true, price: true, saleUnit: true, stock: true, _count: { select: { comboItems: true } } },
    })
    if (products.length !== ids.length) return { ok: false, message: "Uno de los productos ya no existe. Recarga la página." }
    const combo = products.find((p) => p._count.comboItems)
    if (combo) return { ok: false, message: `“${combo.name}” es un combo y no lleva stock propio.` }
    const byId = new Map(products.map((p) => [p.id, p]))
    const source = byId.get(d.sourceId)!
    const outs = d.outputs.map((o) => ({ ...o, product: byId.get(o.productId)! }))
    const r = transform(
      { quantity: d.quantity, unit: source.saleUnit, unitCost: source.cost },
      outs.map((o) => ({ quantity: o.quantity, unit: o.product.saleUnit, price: o.product.price })),
      d.waste,
    )
    if (!r.ok) return r
    // Solo quien puede cambiar productos deja el costo nuevo; un empleado mueve el stock.
    const updateCosts = d.updateCosts && source.cost > 0 && can(ctx.role, "products:manage")

    const done = await db.$transaction(async (tx) => {
      // Baja el stock solo si alcanza en este momento (otra venta pudo llevárselo).
      const taken = await tx.product.updateMany({ where: { id: source.id, businessId: ctx.businessId, stock: { gte: d.quantity } }, data: { stock: { decrement: d.quantity } } })
      if (taken.count !== 1) return false
      const outputs: SavedOutput[] = []
      for (const [i, o] of outs.entries()) {
        // Costo promedio con lo que ya había, para no cambiar el valor del stock anterior.
        const now = await tx.product.findUniqueOrThrow({ where: { id: o.product.id }, select: { stock: true, cost: true } })
        const before = now.cost > 0 ? Math.max(0, now.stock) : 0
        const cost = updateCosts ? Math.round((before * now.cost + o.quantity * r.unitCosts[i]) / (before + o.quantity)) : now.cost
        outputs.push({ productId: o.product.id, name: o.product.name, unit: o.product.saleUnit, quantity: o.quantity, unitCost: cost, costBefore: now.cost })
      }
      const t = await tx.transformation.create({
        data: { businessId: ctx.businessId, sourceId: source.id, sourceName: source.name, unit: source.saleUnit, quantity: d.quantity, cost: r.cost, waste: r.waste, outputs, note: d.note, createdById: ctx.user.id },
      })
      const base = { businessId: ctx.businessId, transformationId: t.id, createdById: ctx.user.id }
      await tx.inventoryMovement.create({ data: { ...base, productId: source.id, type: "OUT", quantity: -d.quantity, unitCost: source.cost, reason: "Transformación" } })
      for (const [i, o] of outputs.entries()) {
        await tx.product.update({ where: { id: o.productId }, data: { stock: { increment: o.quantity }, trackStock: true, cost: o.unitCost } })
        await tx.inventoryMovement.create({ data: { ...base, productId: o.productId, type: "IN", quantity: o.quantity, unitCost: r.unitCosts[i], reason: `Transformación de ${source.name}`.slice(0, 120) } })
        const price = byId.get(o.productId)!.price
        await recordPriceChange(tx, ctx.businessId, { id: o.productId, cost: o.costBefore, price }, { cost: o.unitCost, price }, "Transformación", { detail: source.name, userId: ctx.user.id })
      }
      return true
    })
    if (!done) return { ok: false, message: `No alcanza: tienes ${formatQuantity(Math.max(0, source.stock), source.saleUnit)} de ${source.name}.` }
    summary = r.waste > 0 ? ` Merma: ${formatQuantity(r.waste, source.saleUnit)}.` : ""
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: `Transformación guardada y stock al día.${summary}` }
}

/** Deshace una transformación: devuelve el stock y el costo que tenía cada producto, si nadie lo cambió después. */
export async function undoTransformation(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Transformación no encontrada." }
  try {
    // Devuelve también los costos: solo quien puede cambiar productos.
    assertCan(ctx, "products:manage")
    const failure = await db.$transaction(async (tx): Promise<string | null> => {
      const { count } = await tx.transformation.updateMany({ where: { id, businessId: ctx.businessId, undoneAt: null }, data: { undoneAt: new Date() } })
      if (count !== 1) return "Esa transformación ya se deshizo."
      const t = await tx.transformation.findUniqueOrThrow({ where: { id } })
      const movements = await tx.inventoryMovement.findMany({ where: { businessId: ctx.businessId, transformationId: id }, include: { product: { select: { name: true, saleUnit: true, stock: true, cost: true, price: true } } } })
      const short = movements.find((m) => m.quantity > 0 && m.product.stock + 1e-9 < m.quantity)
      if (short) throw new UndoBlocked(`Ya vendiste o moviste parte de “${short.product.name}”. Corrige el stock con un ajuste.`)
      const outputs = new Map((t.outputs as SavedOutput[]).map((o) => [o.productId, o]))
      for (const m of movements) {
        const o = m.quantity > 0 ? outputs.get(m.productId) : undefined
        const cost = o && m.product.cost === o.unitCost ? o.costBefore : m.product.cost
        await tx.product.update({ where: { id: m.productId }, data: { stock: { increment: -m.quantity }, cost } })
        await recordPriceChange(tx, ctx.businessId, { id: m.productId, cost: m.product.cost, price: m.product.price }, { cost, price: m.product.price }, "Transformación", { detail: "Se deshizo", userId: ctx.user.id })
      }
      await tx.inventoryMovement.deleteMany({ where: { businessId: ctx.businessId, transformationId: id } })
      return null
    })
    if (failure) return { ok: false, message: failure }
  } catch (error) {
    if (error instanceof UndoBlocked) return { ok: false, message: error.message }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Transformación deshecha. El stock volvió a como estaba." }
}

class UndoBlocked extends Error {}
