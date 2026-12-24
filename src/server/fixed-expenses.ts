import "server-only"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { addDays, startOfDay, toDateKey } from "@/lib/dates"
import { dueBefore, nextDue } from "@/lib/fixed-expenses"
import type { Tx } from "@/server/sale-core"
import { businessManagers, notifyPeople } from "@/server/push"

/** Los gastos fijos de un negocio, con lo necesario para mostrarlos y anotarlos. */
export async function getFixedExpenses(businessId: string) {
  return db.fixedExpense.findMany({
    where: { businessId },
    orderBy: [{ day: "asc" }, { createdAt: "asc" }],
    include: { category: { select: { name: true } }, supplier: { select: { name: true } } },
  })
}

/** Gastos fijos que tocan antes de `until` (incluye los atrasados sin confirmar). */
export async function fixedDueBefore(businessId: string, until: Date, timezone: string) {
  const rows = await db.fixedExpense.findMany({ where: { businessId }, select: { id: true, description: true, amount: true, day: true, lastMonth: true, automatic: true } })
  return dueBefore(rows, until, timezone)
}

/**
 * Marca un mes como resuelto (anotado o saltado). Solo lo logra el primero que llega: si la tarea diaria y una persona
 * lo hacen a la vez, el gasto no queda dos veces.
 */
export async function claimFixedMonth(tx: Tx, businessId: string, id: string, month: string) {
  const row = await tx.fixedExpense.findFirst({ where: { id, businessId }, include: { business: { select: { timezone: true } } } })
  if (!row || nextDue(row, row.business.timezone).month !== month) return false
  const { count } = await tx.fixedExpense.updateMany({ where: { id, businessId, lastMonth: row.lastMonth }, data: { lastMonth: month } })
  return count === 1
}

/** Anota los gastos fijos automáticos que ya tocan, también los de días en que la tarea no corrió. */
export async function recordDueFixed(now = new Date(), businessId?: string) {
  const rows = await db.fixedExpense.findMany({
    where: { automatic: true, businessId, business: { onboardingCompleted: true } },
    include: { business: { select: { timezone: true } } },
  })
  let recorded = 0
  for (const r of rows) {
    const tz = r.business.timezone
    const limit = addDays(startOfDay(now, tz), 1, tz)
    for (const due of dueBefore([r], limit, tz)) {
      const done = await db.$transaction(async (tx) => {
        if (!(await claimFixedMonth(tx, r.businessId, r.id, due.month))) return false
        await tx.expense.create({
          data: {
            businessId: r.businessId,
            description: r.description,
            amount: r.amount,
            hasInvoice: r.hasInvoice,
            categoryId: r.categoryId,
            supplierId: r.supplierId,
            // Si toca hoy, con la hora actual: así entra en el turno de caja que está abierto.
            date: due.dueDate > now || toDateKey(due.dueDate, tz) === toDateKey(now, tz) ? now : due.dueDate,
            automatic: true,
          },
        })
        return true
      })
      if (!done) break
      recorded++
    }
  }
  return recorded
}

/** La tarea diaria: anota los automáticos y avisa al celular de los que hoy toca confirmar. */
export async function runFixedExpenses(now = new Date()) {
  const recorded = await recordDueFixed(now)
  const rows = await db.fixedExpense.findMany({
    where: { automatic: false, business: { onboardingCompleted: true, settings: { paymentReminders: true } } },
    include: { business: { select: { timezone: true, currency: true } } },
  })
  let reminded = 0
  for (const r of rows) {
    if (nextDue(r, r.business.timezone).key !== toDateKey(now, r.business.timezone)) continue
    await notifyPeople(r.businessId, await businessManagers(r.businessId), {
      title: `Hoy toca: ${r.description}`,
      body: `Es un gasto fijo de unos ${formatMoney(r.amount, r.business.currency)}. Confirma el monto en Gastos.`,
      url: "/dashboard/gastos",
      tag: `fijo-${r.id}`,
    })
    reminded++
  }
  return { recorded, reminded }
}
