"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { changesText } from "@/lib/activity-areas"
import { formatMoney, formatNumber } from "@/lib/currency"
import { dateKeyToUtc } from "@/lib/dates"
import { canUseFeature } from "@/lib/plans"
import {
  balanceSettingsSchema,
  idSchema,
  loanSchema,
  loanPaymentSchema,
  withdrawalSchema,
  type BalanceSettingsInput,
  type LoanInput,
  type LoanPaymentInput,
  type WithdrawalInput,
} from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const PRO_MESSAGE = "El balance y los retiros del dueño son parte del plan Pro."

async function ctxForBalance() {
  const ctx = await requireBusiness()
  assertCan(ctx, "finances:view")
  return ctx
}

function done(message: string): ActionResult {
  revalidatePath("/dashboard", "layout")
  return { ok: true, message }
}

/** Registra un retiro del dueño: plata (de la caja o del banco) o productos (salen del stock, al costo). */
export async function createWithdrawal(input: WithdrawalInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = withdrawalSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  try {
    assertCan(ctx, "finances:view")
    if (!canUseFeature(ctx.business.plan, "balance")) return { ok: false, message: PRO_MESSAGE }
    // A mediodía del día elegido, para que no se corra de día por la zona horaria.
    const date = new Date(dateKeyToUtc(v.date, ctx.timezone).getTime() + 12 * 3_600_000)

    if (v.kind !== "GOODS") {
      await db.ownerWithdrawal.create({
        data: {
          businessId: ctx.businessId,
          amount: v.amount!,
          date,
          source: v.source,
          kind: v.kind,
          note: v.note,
          createdById: ctx.user.id,
        },
      })
      return done(v.kind === "DEPOSIT" ? "Aporte de dinero anotado" : "Retiro anotado")
    }

    const product = await db.product.findFirst({ where: { id: v.productId!, businessId: ctx.businessId } })
    if (!product) return { ok: false, message: "Ese producto ya no existe. Recarga la página." }
    const qty = v.quantity!
    if (product.trackStock && product.stock < qty) {
      return { ok: false, message: `Solo tienes ${formatNumber(Math.max(0, product.stock))} unidades registradas de ${product.name}.` }
    }
    await db.$transaction([
      db.ownerWithdrawal.create({
        data: {
          businessId: ctx.businessId,
          amount: product.cost * qty,
          date,
          source: "STOCK",
          kind: "GOODS",
          productId: product.id,
          quantity: qty,
          note: v.note ?? product.name,
          createdById: ctx.user.id,
        },
      }),
      ...(product.trackStock
        ? [
            db.product.update({ where: { id: product.id }, data: { stock: { decrement: qty } } }),
            db.inventoryMovement.create({
              data: {
                businessId: ctx.businessId,
                productId: product.id,
                type: "OUT",
                quantity: -qty,
                unitCost: product.cost,
                reason: "Retiro del dueño (consumo propio)",
                createdById: ctx.user.id,
              },
            }),
          ]
        : []),
    ])
    return done(`Retiro anotado: ${qty} × ${product.name}`)
  } catch (error) {
    return toActionError(error)
  }
}

/** Borra un retiro. Si eran productos, devuelve las unidades al stock; si era una cuota, lo que se debe vuelve a subir. */
export async function deleteWithdrawal(id: string): Promise<ActionResult> {
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Retiro no encontrado." }
  try {
    const ctx = await ctxForBalance()
    const w = await db.ownerWithdrawal.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId } })
    if (!w) return { ok: false, message: "Retiro no encontrado." }
    const product =
      w.kind === "GOODS" && w.productId ? await db.product.findFirst({ where: { id: w.productId, businessId: ctx.businessId } }) : null
    await db.$transaction([
      db.ownerWithdrawal.delete({ where: { id: w.id } }),
      ...(w.kind === "LOAN" && w.loanId ? [db.loan.updateMany({ where: { id: w.loanId, businessId: ctx.businessId }, data: { balance: { increment: w.amount } } })] : []),
      ...(product?.trackStock && w.quantity
        ? [
            db.product.update({ where: { id: product.id }, data: { stock: { increment: w.quantity } } }),
            db.inventoryMovement.create({
              data: {
                businessId: ctx.businessId,
                productId: product.id,
                type: "IN",
                quantity: w.quantity,
                unitCost: product.cost,
                reason: "Se borró un retiro del dueño",
                createdById: ctx.user.id,
              },
            }),
          ]
        : []),
    ])
    const what = w.kind === "DEPOSIT" ? "el aporte" : w.kind === "LOAN" ? "el pago de la cuota" : "el retiro"
    await logActivity(ctx, "finanzas", `Borró ${what} de ${formatMoney(w.amount, ctx.currency)}${w.note ? ` (${w.note})` : ""}`)
    return done(w.kind === "DEPOSIT" ? "Aporte borrado" : w.kind === "LOAN" ? "Cuota borrada: vuelve a lo que debes" : "Retiro borrado")
  } catch (error) {
    return toActionError(error)
  }
}

/** Sueldo del dueño (meta mensual) y plata en caja y banco hoy (punto de partida del balance). */
export async function saveBalanceSettings(input: BalanceSettingsInput): Promise<ActionResult> {
  const parsed = balanceSettingsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    const ctx = await ctxForBalance()
    if (!canUseFeature(ctx.business.plan, "balance")) return { ok: false, message: PRO_MESSAGE }
    const data = {
      ...(parsed.data.ownerSalary !== undefined ? { ownerSalary: parsed.data.ownerSalary || null } : {}),
      ...(parsed.data.openingCash !== undefined ? { openingCash: parsed.data.openingCash, openingCashAt: new Date() } : {}),
    }
    await db.businessSettings.upsert({
      where: { businessId: ctx.businessId },
      create: { businessId: ctx.businessId, ...data },
      update: data,
    })
    if (parsed.data.openingCash !== undefined) await logActivity(ctx, "finanzas", `Cambió el dinero en caja y banco a ${formatMoney(parsed.data.openingCash ?? 0, ctx.currency)}`)
  } catch (error) {
    return toActionError(error)
  }
  return done("Guardado")
}

export async function saveLoan(input: LoanInput, id?: string): Promise<ActionResult> {
  const parsed = loanSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    const ctx = await ctxForBalance()
    if (!canUseFeature(ctx.business.plan, "balance")) return { ok: false, message: PRO_MESSAGE }
    const { receivedTo, ...fields } = parsed.data
    const data = { ...fields, installment: fields.installment || null, dueDay: fields.dueDay ?? null }
    // Un préstamo nuevo que se acaba de recibir: la plata entra a la caja o al banco.
    const received = !id && receivedTo && fields.balance > 0
    const deposit = received
      ? db.ownerWithdrawal.create({
        data: {
          businessId: ctx.businessId,
          amount: fields.balance,
          date: new Date(),
          source: receivedTo,
          kind: "DEPOSIT",
          note: `Préstamo: ${fields.lender}`,
          createdById: ctx.user.id,
        },
      })
      : null
    if (id) {
      const before = await db.loan.findFirst({ where: { id, businessId: ctx.businessId } })
      const { count } = await db.loan.updateMany({ where: { id, businessId: ctx.businessId }, data })
      if (!before || !count) return { ok: false, message: "Préstamo no encontrado." }
      const cuota = (n: number | null) => (n ? formatMoney(n, ctx.currency) : "ninguna")
      const changes = changesText([
        ["nombre", before.lender, data.lender],
        ["deuda", formatMoney(before.balance, ctx.currency), formatMoney(data.balance, ctx.currency)],
        ["cuota", cuota(before.installment), cuota(data.installment)],
      ])
      if (changes) await logActivity(ctx, "finanzas", `Editó el préstamo de ${before.lender}: ${changes}`)
    } else {
      const loan = db.loan.create({ data: { businessId: ctx.businessId, ...data } })
      if (deposit) await db.$transaction([loan, deposit])
      else await loan
    }
  } catch (error) {
    return toActionError(error)
  }
  return done(id ? "Préstamo actualizado" : "Préstamo anotado")
}

/**
 * Pagaste una cuota: baja lo que debes y, si se dice de dónde salió, la plata sale de la caja o del banco (no es gasto:
 * el gasto son solo los intereses). Con "NONE" solo baja la deuda, para quien ya anotó el pago de otra forma.
 */
export async function payLoanInstallment(id: string, input: LoanPaymentInput): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Préstamo no encontrado." }
  const parsed = loanPaymentSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { amount, source } = parsed.data
  try {
    const ctx = await ctxForBalance()
    if (!canUseFeature(ctx.business.plan, "balance")) return { ok: false, message: PRO_MESSAGE }
    const loan = await db.loan.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!loan) return { ok: false, message: "Préstamo no encontrado." }
    if (amount > loan.balance) return { ok: false, message: `Solo debes ${formatMoney(loan.balance, ctx.currency)} de este préstamo.`, fieldErrors: { amount: ["Es más de lo que debes"] } }
    const paid = await db.$transaction(async (tx) => {
      // Solo si nadie más lo cambió mientras tanto (doble toque, otra persona).
      const { count } = await tx.loan.updateMany({ where: { id: loan.id, balance: loan.balance }, data: { balance: { decrement: amount } } })
      if (count && source !== "NONE") {
        await tx.ownerWithdrawal.create({
          data: { businessId: ctx.businessId, amount, date: new Date(), source, kind: "LOAN", loanId: loan.id, note: `Cuota ${loan.lender}`, createdById: ctx.user.id },
        })
      }
      return count === 1
    })
    if (!paid) return { ok: false, message: "Ese préstamo acaba de cambiar. Recarga la página." }
    await logActivity(ctx, "finanzas", `Anotó el pago de ${formatMoney(amount, ctx.currency)} del préstamo de ${loan.lender} (${source === "NONE" ? "solo bajó la deuda, sin sacar dinero" : source === "BANK" ? "del banco" : "de la caja"})`)
    return done(source === "NONE" ? "Cuota descontada de lo que debes" : `Cuota pagada. Salió ${source === "BANK" ? "del banco" : "de la caja"}.`)
  } catch (error) {
    return toActionError(error)
  }
}

export async function deleteLoan(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Préstamo no encontrado." }
  try {
    const ctx = await ctxForBalance()
    const loan = await db.loan.findFirst({ where: { id, businessId: ctx.businessId }, select: { lender: true, balance: true } })
    const { count } = await db.loan.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!loan || !count) return { ok: false, message: "Préstamo no encontrado." }
    await logActivity(ctx, "finanzas", `Borró el préstamo de ${loan.lender} (debía ${formatMoney(loan.balance, ctx.currency)})`)
  } catch (error) {
    return toActionError(error)
  }
  return done("Préstamo borrado")
}
