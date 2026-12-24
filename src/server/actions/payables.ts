"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { dateKeyToInstant, formatDate, toDateKey, zonedTimeToUtc } from "@/lib/dates"
import { canUseFeature } from "@/lib/plans"
import { idSchema, payablePaymentSchema, payableSchema, type PayableInput } from "@/lib/validations"
import { purchaseCategory } from "@/server/purchases"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

/** Anota un pago pendiente a un proveedor (factura por pagar) con su fecha de vencimiento. */
export async function createPayable(input: PayableInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = payableSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { description, supplierName, amount, dueDate, hasInvoice = true, invoiceDate } = parsed.data
  let createdSupplier: string | null = null

  try {
    assertCan(ctx, "suppliers:manage")
    if (!canUseFeature(ctx.business.plan, "suppliers")) return { ok: false, message: "Los pagos a proveedores son parte del plan Pro." }
    let supplierId: string | null = null
    if (supplierName) {
      const existing = await db.supplier.findFirst({
        where: { businessId: ctx.businessId, name: { equals: supplierName, mode: "insensitive" } },
        select: { id: true },
      })
      if (existing) supplierId = existing.id
      else {
        supplierId = (await db.supplier.create({ data: { businessId: ctx.businessId, name: supplierName } })).id
        createdSupplier = supplierName
      }
    }
    const [y, m, d] = dueDate.split("-").map(Number)
    const [iy, im, id] = invoiceDate ? invoiceDate.split("-").map(Number) : []
    await db.payable.create({
      data: {
        businessId: ctx.businessId,
        supplierId,
        description,
        amount,
        // A mediodía del día de vencimiento, en la zona del negocio.
        dueDate: zonedTimeToUtc(y, m, d, ctx.timezone, 12),
        hasInvoice,
        invoiceDate: hasInvoice ? (invoiceDate ? zonedTimeToUtc(iy, im, id, ctx.timezone, 12) : new Date()) : null,
        createdById: ctx.user.id,
      },
    })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return {
    ok: true,
    message: createdSupplier
      ? `Pago pendiente guardado. Creamos la ficha de ${createdSupplier} en Proveedores.`
      : "Pago pendiente guardado. Te avisaremos antes de que venza.",
  }
}

/**
 * Anota un pago (completo o un abono). Cada pago queda como gasto en la categoría de compras a proveedores: en el mes
 * de la factura (ahí se descuenta su IVA en el F29) y con la fecha en que de verdad salió el dinero, que es la que
 * usan el flujo de caja y el cierre de caja.
 */
export async function markPayablePaid(id: string, input: { amount?: number; date?: string } = {}): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Pago no encontrado." }
  const parsed = payablePaymentSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  let expenseDate: Date
  let left: number
  try {
    assertCan(ctx, "suppliers:manage")
    const payable = await db.payable.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId, paidAt: null } })
    if (!payable) return { ok: false, message: "Ese pago ya no está pendiente." }
    const owed = payable.amount - payable.paidAmount
    const amount = parsed.data.amount ?? owed
    if (amount > owed) return { ok: false, message: `Solo debes ${formatMoney(owed, ctx.currency)} de este pago.`, fieldErrors: { amount: ["Es más de lo que debes"] } }
    left = owed - amount
    if (parsed.data.date && parsed.data.date > toDateKey(new Date(), ctx.timezone)) return { ok: false, message: "La fecha del pago no puede ser futura.", fieldErrors: { date: ["Fecha futura"] } }
    const paidOn = parsed.data.date ? dateKeyToInstant(parsed.data.date, ctx.timezone) : new Date()
    const categoryId = await purchaseCategory(ctx.businessId)
    expenseDate = payable.hasInvoice ? (payable.invoiceDate ?? payable.createdAt) : paidOn
    const share = (paid: number) => Math.round((payable.specificTax * paid) / payable.amount)
    await db.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          businessId: ctx.businessId,
          description: left || payable.paidAmount ? `${payable.description} (${left ? "abono" : "saldo"})`.slice(0, 120) : payable.description,
          amount,
          date: expenseDate,
          paidAt: paidOn,
          hasInvoice: payable.hasInvoice,
          // Lo que no descuenta IVA se reparte entre los abonos; el último se lleva el resto exacto.
          specificTax: share(payable.paidAmount + amount) - share(payable.paidAmount),
          categoryId,
          supplierId: payable.supplierId,
          payableId: payable.id,
          createdById: ctx.user.id,
        },
      })
      // Solo si nadie más lo pagó mientras tanto (doble toque, otra persona).
      const done = await tx.payable.updateMany({
        where: { id: payable.id, paidAt: null, paidAmount: payable.paidAmount },
        data: { paidAmount: { increment: amount }, ...(left ? {} : { paidAt: paidOn, expenseId: expense.id }) },
      })
      if (done.count !== 1) throw new Error("PAYABLE_CHANGED")
    })
  } catch (error) {
    if (error instanceof Error && error.message === "PAYABLE_CHANGED") return { ok: false, message: "Ese pago acaba de cambiar. Recarga la página." }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  if (left) return { ok: true, message: `Abono anotado. Quedan ${formatMoney(left, ctx.currency)} por pagar.` }
  const sameDay = formatDate(expenseDate, ctx.timezone) === formatDate(new Date(), ctx.timezone)
  return {
    ok: true,
    message: sameDay
      ? "Pagado. Quedó registrado como gasto de hoy."
      : `Pagado. Quedó como gasto del ${formatDate(expenseDate, ctx.timezone, { day: "numeric", month: "long" })}.`,
  }
}

export async function deletePayable(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Pago no encontrado." }
  try {
    assertCan(ctx, "suppliers:manage")
    const payable = await db.payable.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId }, select: { description: true, amount: true, _count: { select: { taxDocuments: true } } } })
    if (payable?._count.taxDocuments) return { ok: false, message: "Es de una factura de OrdenFiscal. Ábrela ahí y vuelve a ponerla en revisión antes de borrarlo." }
    const { count } = await db.payable.deleteMany({ where: { id: parsedId.data, businessId: ctx.businessId, paidAt: null } })
    if (!payable || count === 0) return { ok: false, message: "Pago no encontrado." }
    await logActivity(ctx, "gastos", `Eliminó el pago pendiente “${payable.description}” de ${formatMoney(payable.amount, ctx.currency)}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Pago pendiente eliminado" }
}
