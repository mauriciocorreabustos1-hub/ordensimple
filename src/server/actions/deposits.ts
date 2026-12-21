"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { dateKeyToInstant } from "@/lib/dates"
import { canUseFeature } from "@/lib/plans"
import { depositSchema, idSchema, type DepositInput } from "@/lib/validations"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

/** Anota lo que llegó al banco por tarjetas o transferencias. Solo sirve para comparar: no suma ventas ni ingresos. */
export async function createDeposit(input: DepositInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = depositSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    assertCan(ctx, "finances:view")
    if (!canUseFeature(ctx.business.plan, "cashflow")) return { ok: false, message: "Revisar los depósitos es parte del plan Pro." }
    const { date, ...data } = parsed.data
    await db.paymentDeposit.create({ data: { ...data, date: dateKeyToInstant(date, ctx.timezone), businessId: ctx.businessId, createdById: ctx.user.id } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/flujo-caja", "layout")
  return { ok: true, message: "Depósito anotado" }
}

export async function deleteDeposit(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Depósito no encontrado." }
  try {
    assertCan(ctx, "finances:view")
    const { count } = await db.paymentDeposit.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!count) return { ok: false, message: "Depósito no encontrado." }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/flujo-caja", "layout")
  return { ok: true, message: "Depósito borrado" }
}
