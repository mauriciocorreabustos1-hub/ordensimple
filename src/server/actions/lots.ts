"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { undatedQuantity } from "@/lib/lots"
import { canUseFeature } from "@/lib/plans"
import { formatQuantity, validQuantity } from "@/lib/units"
import { idSchema, lotEditSchema, lotSchema, type LotEditInput, type LotInput } from "@/lib/validations"
import { addLot, lotDate } from "@/server/lots"
import { assertCan, requireBusiness, type BusinessContext } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const NOT_FOUND = { ok: false as const, message: "Ese lote ya no existe. Recarga la página." }

function gate(ctx: BusinessContext) {
  assertCan(ctx, "inventory:manage")
  return canUseFeature(ctx.business.plan, "inventory") ? null : { ok: false as const, message: "El inventario es parte del plan Pro." }
}

/** Anota la fecha de una parte del stock que ya está (no cambia el stock). */
export async function dateStock(productId: string, input: LotInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = lotSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const failure = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "product" WHERE "id" = ${productId} AND "businessId" = ${ctx.businessId} FOR UPDATE`
      const product = await tx.product.findFirst({
        where: { id: productId, businessId: ctx.businessId, trackStock: true },
        select: { stock: true, saleUnit: true, lots: { where: { remaining: { gt: 0 } }, select: { remaining: true } } },
      })
      if (!product) return "Ese producto ya no existe o no lleva control de stock."
      if (!validQuantity(d.quantity, product.saleUnit)) return "Revisa la cantidad."
      const free = undatedQuantity(product.stock, product.lots)
      if (d.quantity > free) return free > 0 ? `Solo quedan ${formatQuantity(free, product.saleUnit)} sin fecha.` : "Todo el stock ya tiene su fecha anotada."
      await addLot(tx, ctx.businessId, productId, { quantity: d.quantity, expiresAt: lotDate(d.expiresAt, ctx.timezone), code: d.code })
      return null
    })
    if (failure) return { ok: false, message: failure }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Vencimiento anotado" }
}

/** Corrige la fecha o el número de un lote. */
export async function updateLot(id: string, input: LotEditInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = lotEditSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const { count } = await db.productLot.updateMany({ where: { id, businessId: ctx.businessId }, data: { expiresAt: lotDate(parsed.data.expiresAt, ctx.timezone), code: parsed.data.code || null } })
    if (!count) return NOT_FOUND
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Lote actualizado" }
}

/** Quita la fecha: el stock sigue igual, solo queda sin vencimiento anotado. */
export async function deleteLot(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const { count } = await db.productLot.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!count) return NOT_FOUND
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Fecha quitada. El stock no cambió" }
}
