"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { firstLastMonth, nextDue } from "@/lib/fixed-expenses"
import { isHonorarium } from "@/lib/income-statement"
import { budgetsSchema, fixedExpenseSchema, idSchema, type BudgetsInput, type FixedExpenseInput } from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { claimFixedMonth, recordDueFixed } from "@/server/fixed-expenses"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

/** Lo máximo por negocio: más que esto suele ser un error. */
const MAX_FIXED = 60

/** Crea un gasto fijo (id null) o lo cambia. Los gastos ya anotados no se tocan. */
export async function saveFixedExpense(id: string | null, input: FixedExpenseInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = fixedExpenseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (id !== null && !idSchema.safeParse(id).success) return { ok: false, message: "Gasto fijo no encontrado." }
  const { categoryId, supplierName, includeThisMonth, hasInvoice = false, ...data } = parsed.data
  let recorded = 0
  try {
    assertCan(ctx, "expenses:edit")
    const category = categoryId ? await db.expenseCategory.findFirst({ where: { id: categoryId, businessId: ctx.businessId } }) : null
    if (categoryId && !category) return { ok: false, message: "Esa categoría ya no existe. Recarga la página." }
    if (data.automatic && isHonorarium(category?.name)) return { ok: false, message: "Las boletas de honorarios llevan retención: elige que te avisemos para confirmarla cada mes." }
    const supplier = supplierName
      ? ((await db.supplier.findFirst({ where: { businessId: ctx.businessId, name: { equals: supplierName, mode: "insensitive" } }, select: { id: true } })) ??
        (await db.supplier.create({ data: { businessId: ctx.businessId, name: supplierName }, select: { id: true } })))
      : null
    const values = { ...data, hasInvoice, categoryId: category?.id ?? null, supplierId: supplier?.id ?? null }
    if (id) {
      const { count } = await db.fixedExpense.updateMany({ where: { id, businessId: ctx.businessId }, data: values })
      if (!count) return { ok: false, message: "Gasto fijo no encontrado." }
    } else {
      if ((await db.fixedExpense.count({ where: { businessId: ctx.businessId } })) >= MAX_FIXED) return { ok: false, message: `Puedes tener hasta ${MAX_FIXED} gastos fijos.` }
      await db.fixedExpense.create({ data: { ...values, businessId: ctx.businessId, lastMonth: firstLastMonth(includeThisMonth ?? false, new Date(), ctx.timezone) } })
    }
    // Si ya le tocaba, se anota ahora y no mañana.
    if (data.automatic) recorded = await recordDueFixed(new Date(), ctx.businessId)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: `Gasto fijo guardado${recorded ? ". El de este mes ya quedó anotado" : ""}` }
}

/** Este mes no hubo ese gasto: se pasa al siguiente sin anotar nada. */
export async function skipFixedExpense(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Gasto fijo no encontrado." }
  try {
    assertCan(ctx, "expenses:edit")
    const row = await db.fixedExpense.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!row) return { ok: false, message: "Gasto fijo no encontrado." }
    const month = nextDue(row, ctx.timezone).month
    await db.$transaction((tx) => claimFixedMonth(tx, ctx.businessId, id, month))
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Listo, este mes no se anota" }
}

export async function deleteFixedExpense(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Gasto fijo no encontrado." }
  try {
    assertCan(ctx, "expenses:edit")
    const fixed = await db.fixedExpense.findFirst({ where: { id, businessId: ctx.businessId }, select: { description: true, amount: true } })
    const { count } = await db.fixedExpense.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!fixed || !count) return { ok: false, message: "Gasto fijo no encontrado." }
    await logActivity(ctx, "gastos", `Eliminó el gasto fijo “${fixed.description}” de ${formatMoney(fixed.amount, ctx.currency)}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Gasto fijo eliminado" }
}

/** Presupuesto del mes por categoría de gasto (0: sin presupuesto). */
export async function saveBudgets(input: BudgetsInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = budgetsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    assertCan(ctx, "expenses:edit")
    await db.$transaction(parsed.data.map((b) => db.expenseCategory.updateMany({ where: { id: b.categoryId, businessId: ctx.businessId }, data: { monthlyBudget: b.amount || null } })))
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Presupuesto guardado" }
}
