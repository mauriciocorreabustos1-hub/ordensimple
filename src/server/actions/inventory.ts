"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { formatNumber } from "@/lib/currency"
import { canUseFeature } from "@/lib/plans"
import { formatQuantity, roundQuantity, SALE_UNIT_INFO, saleUnitOf, validQuantity } from "@/lib/units"
import { inventoryMovementSchema, type InventoryMovementInput } from "@/lib/validations"
import { addLot, lotDate } from "@/server/lots"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const DEFAULT_REASON = { IN: "Entrada de mercadería", OUT: "Salida", ADJUSTMENT: "Ajuste por conteo", WASTE: "Merma" } as const

export async function createInventoryMovement(input: InventoryMovementInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = inventoryMovementSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { productId, type, quantity, reason, expiresAt, lotCode, lotId } = parsed.data

  if (type !== "ADJUSTMENT" && quantity <= 0) return { ok: false, message: "Ingresa una cantidad mayor a 0." }

  try {
    assertCan(ctx, "inventory:manage")
    if (!canUseFeature(ctx.business.plan, "inventory")) {
      return { ok: false, message: "El inventario es parte del plan Pro." }
    }
    if (type === "WASTE" && !canUseFeature(ctx.business.plan, "waste")) {
      return { ok: false, message: "Registrar merma y vencidos es parte del plan Pro." }
    }

    const product = await db.product.findFirst({ where: { id: productId, businessId: ctx.businessId }, include: { _count: { select: { comboItems: true } } } })
    if (!product) return { ok: false, message: "Ese producto ya no existe. Recarga la página." }
    if (product._count.comboItems) return { ok: false, message: "Un combo no lleva stock propio: mueve el de los productos que trae." }
    if ((quantity > 0 || type !== "ADJUSTMENT") && !validQuantity(quantity, product.saleUnit)) {
      return { ok: false, message: product.saleUnit === "u" ? "Este producto se cuenta por unidad: usa una cantidad entera." : `Usa hasta ${SALE_UNIT_INFO[saleUnitOf(product.saleUnit)].finest}.` }
    }

    let delta: number
    if (type === "IN") delta = quantity
    else if (type === "OUT" || type === "WASTE") {
      if (product.stock < quantity) {
        return {
          ok: false,
          message: `Solo tienes ${product.saleUnit === "u" ? `${formatNumber(Math.max(0, product.stock))} unidades` : formatQuantity(Math.max(0, product.stock), product.saleUnit)} registradas de ${product.name}.`,
        }
      }
      delta = -quantity
    } else delta = roundQuantity(quantity - product.stock, product.saleUnit)

    if (delta === 0) return { ok: true, message: "El stock ya coincide con tu conteo" }

    const lotFailed = await db.$transaction(async (tx) => {
      // Si se dice de qué lote sale, se descuenta de ese (y no del que vence antes).
      if (lotId && delta < 0 && type !== "ADJUSTMENT") {
        const { count } = await tx.productLot.updateMany({ where: { id: lotId, productId: product.id, businessId: ctx.businessId, remaining: { gte: quantity } }, data: { remaining: { decrement: quantity } } })
        if (!count) return true
      }
      await tx.product.update({
        where: { id: product.id },
        // Registrar un movimiento activa el control de stock si estaba apagado.
        data: { stock: { increment: delta }, trackStock: true },
      })
      if (type === "IN" && expiresAt) await addLot(tx, ctx.businessId, product.id, { quantity, expiresAt: lotDate(expiresAt, ctx.timezone), code: lotCode })
      await tx.inventoryMovement.create({
        data: {
          businessId: ctx.businessId,
          productId: product.id,
          type,
          quantity: delta,
          // La merma se valoriza al costo del producto (para saber cuánta plata se perdió).
          unitCost: product.cost,
          reason: reason ?? DEFAULT_REASON[type],
          createdById: ctx.user.id,
        },
      })
      return false
    })
    if (lotFailed) return { ok: false, message: "En ese lote no queda esa cantidad. Revisa o elige otro." }
    if (type !== "IN") await logActivity(ctx, "stock", `${type === "WASTE" ? "Merma" : type === "OUT" ? "Salida" : "Conteo"} de ${product.name}: stock de ${formatNumber(product.stock)} a ${formatNumber(roundQuantity(product.stock + delta, product.saleUnit))}${reason ? ` (${reason})` : ""}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: type === "WASTE" ? "Merma registrada" : "Movimiento registrado" }
}

export type StockScanResult = ActionResult & { failed?: { productId: string; message: string }[] }

/**
 * Ingreso o conteo hecho con el lector: varios productos de una vez. Cada uno pasa por las mismas reglas que un
 * movimiento a mano (permisos, plan, combos, decimales), y queda en el historial con su motivo y quién lo hizo.
 */
export async function applyStockScan(input: { type: "IN" | "ADJUSTMENT"; items: { productId: string; quantity: number }[] }): Promise<StockScanResult> {
  if (input.type !== "IN" && input.type !== "ADJUSTMENT") return { ok: false, message: "Elige ingreso o conteo." }
  const items = Array.isArray(input.items) ? input.items.slice(0, 501) : []
  if (!items.length) return { ok: false, message: "Escanea al menos un producto." }
  if (items.length > 500) return { ok: false, message: "Máximo 500 productos por vez. Guarda y sigue en otra tanda." }
  if (new Set(items.map((i) => i.productId)).size !== items.length) return { ok: false, message: "Un producto aparece dos veces. Recarga la página." }
  const reason = input.type === "IN" ? "Ingreso con lector" : "Conteo físico con lector"
  const failed: { productId: string; message: string }[] = []
  let done = 0
  for (const item of items) {
    const r = await createInventoryMovement({ productId: String(item.productId), type: input.type, quantity: Number(item.quantity), reason })
    if (r.ok) done++
    else failed.push({ productId: String(item.productId), message: r.message ?? "No se pudo guardar." })
  }
  if (!done && failed.length) return { ok: false, message: failed[0].message, failed }
  return { ok: true, message: `${done === 1 ? "1 producto actualizado" : `${done} productos actualizados`}${failed.length ? `; ${failed.length} con problemas` : ""}`, failed }
}
