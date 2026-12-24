import "server-only"
import { db } from "@/lib/db"
import { applyMoves } from "@/lib/split-payment"
import { splitMoves } from "@/server/split-payment"
import { addDays, formatDate, startOfDay, startOfMonth, toDateKey, toMonthKey, zonedParts } from "@/lib/dates"
import { dueBefore, shiftMonth } from "@/lib/fixed-expenses"
import { ppmAmount, vatDueDate, vatInfo } from "@/lib/vat"
import { getYearSummary } from "@/server/queries/results"
import type { ChartPoint } from "@/components/dashboard/sales-expenses-chart"
import { getDebtors } from "@/server/queries/fiado"
import { fixedDueBefore } from "@/server/fixed-expenses"
import { payablesDueBefore } from "@/server/queries/payables"
import { CASH_OUT, paidIn } from "@/server/queries/cash"
import { cardFeesBetween, cardFeesSeries, cardFeesSince } from "@/server/queries/card-fees"
import { CARD_FEES } from "@/server/queries/results"

type Row = { bucket: string; total: bigint | number | null }

/**
 * Flujo de caja de un mes: la plata que de verdad entró (ventas cobradas y abonos de fiado; lo fiado no entra
 * hasta que lo pagan) y la que salió (gastos, el día en que se pagaron y no el de la factura), día a día.
 */
export async function getCashFlow(businessId: string, from: Date, to: Date, timezone: string) {
  const [salesIn, paymentsIn, out, byMethod, abonosBy, byCategory, fiadoSold, withdrawalsOut, depositsIn, moves, loansOut, feesOut, feesTotal] = await Promise.all([
    db.$queryRaw<Row[]>`
      SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("total") AS total
      FROM "sale" WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to} AND "paymentMethod" <> 'FIADO'
      GROUP BY bucket`,
    db.$queryRaw<Row[]>`
      SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("amount") AS total
      FROM "customer_payment" WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to}
      GROUP BY bucket`,
    db.$queryRaw<Row[]>`
      SELECT to_char((COALESCE("paidAt", "date") AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("amount") AS total
      FROM "expense" WHERE "businessId" = ${businessId} AND COALESCE("paidAt", "date") >= ${from} AND COALESCE("paidAt", "date") < ${to}
      GROUP BY bucket`,
    db.sale.groupBy({
      by: ["paymentMethod"],
      where: { businessId, date: { gte: from, lt: to }, paymentMethod: { not: "FIADO" } },
      _sum: { total: true },
    }),
    db.customerPayment.aggregate({ where: { businessId, date: { gte: from, lt: to } }, _sum: { amount: true } }),
    db.$queryRaw<{ name: string | null; total: bigint | number | null }[]>`
      SELECT c."name", SUM(e."amount") AS total
      FROM "expense" e LEFT JOIN "expense_category" c ON c."id" = e."categoryId"
      WHERE e."businessId" = ${businessId} AND COALESCE(e."paidAt", e."date") >= ${from} AND COALESCE(e."paidAt", e."date") < ${to}
      GROUP BY c."name" ORDER BY total DESC`,
    db.sale.aggregate({ where: { businessId, date: { gte: from, lt: to }, paymentMethod: "FIADO" }, _sum: { total: true } }),
    // Plata que sacó el dueño: no es gasto, pero sí sale de la caja o del banco.
    db.$queryRaw<Row[]>`
      SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("amount") AS total
      FROM "owner_withdrawal" WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to} AND "kind" = 'MONEY'
      GROUP BY bucket`,
    // Plata que puso el dueño (ahorros, un préstamo, sencillo): entra, pero no es venta.
    db.$queryRaw<Row[]>`
      SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("amount") AS total
      FROM "owner_withdrawal" WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to} AND "kind" = 'DEPOSIT'
      GROUP BY bucket`,
    splitMoves(businessId, from, to),
    // Cuotas de préstamos: sale plata, pero no es gasto ni retiro.
    db.$queryRaw<Row[]>`
      SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS bucket, SUM("amount") AS total
      FROM "owner_withdrawal" WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to} AND "kind" = 'LOAN'
      GROUP BY bucket`,
    // La máquina deposita menos de lo que se vendió: su comisión nunca llega a la cuenta.
    cardFeesSeries(businessId, from, to, timezone, "day"),
    cardFeesBetween(businessId, from, to),
  ])
  // Redondeadas por día pueden sumar unos pesos distinto que el mes: la diferencia va al último día, para calzar con Reportes.
  const lastFee = [...feesOut.keys()].sort().at(-1)
  if (lastFee) feesOut.set(lastFee, feesOut.get(lastFee)! + feesTotal - [...feesOut.values()].reduce((s, n) => s + n, 0))

  const map = (rows: Row[]) => new Map(rows.map((r) => [r.bucket, Number(r.total ?? 0)]))
  const sIn = map(salesIn)
  const pIn = map(paymentsIn)
  const sOut = map(out)
  const wOut = map(withdrawalsOut)
  const dIn = map(depositsIn)
  const lOut = map(loansOut)

  // Días del mes hasta hoy (o hasta el final del mes, si ya pasó).
  const today = startOfDay(new Date(), timezone)
  const last = to > addDays(today, 1, timezone) ? addDays(today, 1, timezone) : to
  const days: (ChartPoint & { balance: number })[] = []
  let balance = 0
  for (let d = from; d < last; d = addDays(d, 1, timezone)) {
    const key = toDateKey(d, timezone)
    const inflow = (sIn.get(key) ?? 0) + (pIn.get(key) ?? 0) + (dIn.get(key) ?? 0)
    const outflow = (sOut.get(key) ?? 0) + (wOut.get(key) ?? 0) + (lOut.get(key) ?? 0) + (feesOut.get(key) ?? 0)
    balance += inflow - outflow
    days.push({
      key,
      label: formatDate(d, timezone, { day: "numeric" }),
      fullLabel: formatDate(d, timezone, { weekday: "long", day: "numeric", month: "long" }),
      sales: inflow,
      expenses: outflow,
      balance,
    })
  }

  const inflow = days.reduce((s, d) => s + d.sales, 0)
  const outflow = days.reduce((s, d) => s + d.expenses, 0)
  return {
    days,
    inflow,
    outflow,
    net: inflow - outflow,
    salesIn: [...sIn.values()].reduce((s, n) => s + n, 0),
    abonos: abonosBy._sum.amount ?? 0,
    byMethod: applyMoves(byMethod.map((m) => ({ method: m.paymentMethod, total: m._sum.total ?? 0, count: 0 })), moves).sort((a, b) => b.total - a.total),
    byCategory: byCategory.map((c) => ({ name: c.name ?? "Sin categoría", total: Number(c.total ?? 0) })).concat(lastFee ? [{ name: CARD_FEES, total: feesTotal }] : []).sort((a, b) => b.total - a.total),
    /** Retiros del dueño en plata (salen de la caja o del banco). */
    withdrawals: [...wOut.values()].reduce((s, n) => s + n, 0),
    /** Cuotas de préstamos pagadas (tampoco son gasto). */
    loans: [...lOut.values()].reduce((s, n) => s + n, 0),
    /** Plata que puso el dueño (no es venta). */
    deposits: [...dIn.values()].reduce((s, n) => s + n, 0),
    /** Lo que se vendió fiado este mes: es venta, pero la plata todavía no entra. */
    fiadoSold: fiadoSold._sum.total ?? 0,
    worstDay: days.reduce<(typeof days)[number] | null>((w, d) => (d.sales - d.expenses < (w ? w.sales - w.expenses : 0) ? d : w), null),
  }
}

/** Lo que se necesita del negocio para saber su plata y sus pagos (calza con el contexto de requireBusiness). */
export type CashContext = {
  businessId: string
  timezone: string
  business: { country: string }
  settings: { chargesVat: boolean; vatDueDay: number; ppmRate: number; openingCash?: number | null; openingCashAt?: Date | null }
}

/**
 * Plata en caja y banco: lo que el dueño declaró en Balance, más lo que entró y menos lo que salió desde ese momento.
 * Null si no la ha declarado (no se inventa un saldo).
 */
export async function getCashOnHand(businessId: string, { openingCash, openingCashAt }: Pick<CashContext["settings"], "openingCash" | "openingCashAt">) {
  if (openingCash === null || openingCash === undefined) return null
  if (!openingCashAt) return openingCash
  const createdAt = { gte: openingCashAt }
  const [sales, payments, expenses, owner, fees] = await Promise.all([
    db.sale.aggregate({ where: { businessId, createdAt, paymentMethod: { not: "FIADO" } }, _sum: { total: true } }),
    db.customerPayment.aggregate({ where: { businessId, createdAt }, _sum: { amount: true } }),
    db.expense.aggregate({ where: { businessId, createdAt }, _sum: { amount: true } }),
    db.ownerWithdrawal.groupBy({ by: ["kind"], where: { businessId, createdAt, kind: { in: [...CASH_OUT, "DEPOSIT"] } }, _sum: { amount: true } }),
    cardFeesSince(businessId, openingCashAt),
  ])
  const ownerSum = (kind: string) => owner.find((o) => o.kind === kind)?._sum.amount ?? 0
  return openingCash + (sales._sum.total ?? 0) + (payments._sum.amount ?? 0) + ownerSum("DEPOSIT") - (expenses._sum.amount ?? 0) - CASH_OUT.reduce((s, k) => s + ownerSum(k), 0) - fees
}

export type UpcomingPayment = { id: string; kind: "supplier" | "fixed" | "loan" | "tax"; description: string; amount: number; dueDate: Date; detail: string | null }

/** Impuesto mensual (en Chile, el F29) de este mes y del anterior, si todavía no vence. */
export async function taxesDue(ctx: CashContext, until: Date, now: Date): Promise<UpcomingPayment[]> {
  const vat = vatInfo(ctx.business.country)
  const chile = ctx.business.country === "CL"
  if (!vat || (!ctx.settings.chargesVat && !chile)) return []
  const p = zonedParts(now, ctx.timezone)
  const months = [p.month === 1 ? { year: p.year - 1, month: 12 } : { year: p.year, month: p.month - 1 }, { year: p.year, month: p.month }]
  const today = startOfDay(now, ctx.timezone)
  const out: UpcomingPayment[] = []
  for (const m of months) {
    const dueDate = vatDueDate(m.year, m.month, ctx.settings.vatDueDay, ctx.timezone, ctx.business.country)
    if (dueDate < today || dueDate >= until) continue
    const row = (await getYearSummary(ctx.businessId, m.year, m.month, ctx.timezone, ctx.settings.chargesVat ? vat.rate : null)).rows[m.month - 1]
    const amount = (ctx.settings.chargesVat ? row.vatToPay + (chile ? ppmAmount(row.s.netSales, ctx.settings.ppmRate) : 0) : 0) + row.s.withholding
    if (amount <= 0) continue
    const name = formatDate(new Date(Date.UTC(m.year, m.month - 1, 15)), "UTC", { month: "long" })
    out.push({ id: `tax-${m.year}-${m.month}`, kind: "tax", description: `${chile ? "F29" : vat.label} de ${name}`, amount, dueDate, detail: m.month === p.month ? "Impuesto, con lo anotado hasta hoy" : "Impuesto, aproximado" })
  }
  return out
}

/** Cuotas de préstamos con monto y día de pago que vienen. Si la de este mes ya se pagó antes de su fecha, no se cuenta otra vez. */
export async function loansDue(ctx: CashContext, until: Date, now: Date): Promise<UpcomingPayment[]> {
  const [loans, paid] = await Promise.all([
    db.loan.findMany({ where: { businessId: ctx.businessId, balance: { gt: 0 }, installment: { gt: 0 }, dueDay: { not: null } } }),
    db.ownerWithdrawal.findMany({ where: { businessId: ctx.businessId, kind: "LOAN", loanId: { not: null }, date: { gte: startOfMonth(now, ctx.timezone) } }, select: { loanId: true } }),
  ])
  const today = startOfDay(now, ctx.timezone)
  const thisMonth = toMonthKey(now, ctx.timezone)
  const paidNow = new Set(paid.map((p) => p.loanId))
  return loans.flatMap((l) => {
    let left = l.balance
    return dueBefore([{ day: l.dueDay!, lastMonth: shiftMonth(toMonthKey(now, ctx.timezone), -1) }], until, ctx.timezone)
      .filter((d) => d.dueDate >= today && !(d.month === thisMonth && paidNow.has(l.id)))
      .flatMap((d) => {
        const amount = Math.min(l.installment!, left)
        left -= amount
        return amount > 0 ? [{ id: `loan-${l.id}-${d.month}`, kind: "loan" as const, description: `Cuota ${l.lender}`, amount, dueDate: d.dueDate, detail: "Préstamo" }] : []
      })
  })
}

/** Lo que viene en los próximos días: proveedores (con lo atrasado), gastos fijos, cuotas, impuestos y el fiado por cobrar. */
export async function getCashOutlook(ctx: CashContext, now = new Date(), days = 30) {
  const { businessId, timezone } = ctx
  const limit = addDays(startOfDay(now, timezone), days + 1, timezone)
  const [suppliers, fixed, loans, taxes, debtors] = await Promise.all([
    payablesDueBefore(businessId, limit),
    fixedDueBefore(businessId, limit, timezone),
    loansDue(ctx, limit, now),
    taxesDue(ctx, limit, now),
    getDebtors(businessId),
  ])
  const payables: UpcomingPayment[] = [
    ...suppliers.map((p) => ({ id: p.id, kind: "supplier" as const, description: p.description, amount: p.amount, dueDate: p.dueDate, detail: p.supplier?.name ?? null })),
    ...fixed.map((f) => ({ id: `${f.id}-${f.month}`, kind: "fixed" as const, description: f.description, amount: f.amount, dueDate: f.dueDate, detail: "Gasto fijo" })),
    ...loans,
    ...taxes,
  ].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
  return {
    payables,
    payablesTotal: payables.reduce((s, p) => s + p.amount, 0),
    fiadoTotal: debtors.total,
    fiadoCount: debtors.count,
  }
}

export type CashOutlook = Awaited<ReturnType<typeof getCashOutlook>>

const WEEKS = 4
/** "Harina (abono)" y "Harina (saldo)" son pagos de la factura "Harina". */
const baseName = (s: string) => s.replace(/ \((abono|saldo)\)$/, "").trim().toLowerCase()

/**
 * Pronóstico de caja de las próximas 4 semanas. Parte de la plata que hay hoy. Entra lo que se suele cobrar por ventas y el
 * fiado que se suele recuperar por semana, sin pasar de lo que de verdad deben. Sale lo ya comprometido, en su semana, más
 * los demás gastos al ritmo habitual. Para no contar dos veces, del ritmo se sacan los gastos fijos, los impuestos y las
 * facturas ya pagadas; pero si a proveedores se les suele pagar más de lo que hay anotado por pagar, la diferencia se
 * reparte (las facturas de las próximas semanas todavía no llegan).
 */
export async function getCashForecast(ctx: CashContext, outlook: CashOutlook, cash: number | null, now = new Date()) {
  const { businessId, timezone } = ctx
  const today = startOfDay(now, timezone)
  const from = addDays(today, -WEEKS * 7, timezone)
  const end = addDays(today, WEEKS * 7, timezone)
  const firstSale = await db.sale.findFirst({ where: { businessId }, orderBy: { date: "asc" }, select: { date: true } })
  // Sin 4 semanas de historia, el ritmo sería un invento.
  if (!firstSale || firstSale.date >= addDays(from, 1, timezone)) return null
  const collectedIn = async (gte: Date, lt: Date) => {
    const where = { businessId, date: { gte, lt } }
    const [fees, sales, payments] = await Promise.all([
      cardFeesBetween(businessId, gte, lt),
      db.sale.aggregate({ where: { ...where, paymentMethod: { not: "FIADO" } }, _sum: { total: true } }),
      db.customerPayment.aggregate({ where, _sum: { amount: true } }),
    ])
    // Lo que de verdad llega: sin la comisión de la máquina.
    return { sales: (sales._sum.total ?? 0) - fees, payments: payments._sum.amount ?? 0 }
  }
  const tomorrow = addDays(today, 1, timezone)
  const [past, todayIn, todayOut, credit] = await Promise.all([
    Promise.all(Array.from({ length: WEEKS }, (_, i) => collectedIn(addDays(from, i * 7, timezone), addDays(from, (i + 1) * 7, timezone)))),
    collectedIn(today, tomorrow),
    db.expense.aggregate({ where: { businessId, ...paidIn({ gte: today, lt: tomorrow }) }, _sum: { amount: true } }),
    db.sale.aggregate({ where: { businessId, customerId: { not: null }, paymentMethod: "FIADO", date: { gte: from, lt: today } }, _sum: { total: true } }),
  ])
  const average = (list: number[]) => Math.max(0, Math.round(list.reduce((t, n) => t + n, 0) / list.length))
  const weakest = (list: number[]) => average([...list].sort((x, y) => x - y).slice(0, 2))
  const newCredit = Math.max(0, (credit._sum.total ?? 0) / WEEKS)
  /** Fiado que entraría cada semana: lo de siempre, sin pasar de lo que deben más lo que se va fiando. */
  const recovered = (perWeek: number) => {
    let owed = outlook.fiadoTotal
    return Array.from({ length: WEEKS }, () => {
      const paid = Math.round(Math.min(perWeek, owed))
      owed += newCredit - paid
      return paid
    })
  }
  const [paid, fixedRows, bills] = await Promise.all([
    db.expense.findMany({
      where: { businessId, ...paidIn({ gte: from, lt: today }) },
      select: { description: true, amount: true, paidAt: true, automatic: true, category: { select: { name: true } } },
    }),
    db.fixedExpense.findMany({ where: { businessId }, select: { description: true } }),
    db.payable.findMany({ where: { businessId, paidAmount: { gt: 0 }, updatedAt: { gte: from } }, select: { description: true } }),
  ])
  const fixedNames = new Set(fixedRows.map((f) => baseName(f.description)))
  const billNames = new Set(bills.map((b) => baseName(b.description)))
  const taxes = outlook.payables.some((p) => p.kind === "tax")
  let other = 0
  let suppliers = 0
  for (const e of paid) {
    if (e.automatic || fixedNames.has(baseName(e.description))) continue
    if (e.paidAt && billNames.has(baseName(e.description))) suppliers += e.amount
    else if (!(taxes && /impuesto/i.test(e.category?.name ?? ""))) other += e.amount
  }
  const due = outlook.payables.filter((p) => p.dueDate < end)
  const billsDue = due.filter((p) => p.kind === "supplier").reduce((s, p) => s + p.amount, 0)
  const usual = Math.round((other + Math.max(0, suppliers - billsDue)) / WEEKS)
  const starts = Array.from({ length: WEEKS }, (_, i) => addDays(today, i * 7, timezone))
  const committed = starts.map((start, i) => {
    const stop = addDays(today, (i + 1) * 7, timezone)
    // Lo atrasado cuenta en la primera semana.
    return due.filter((p) => p.dueDate < stop && (i === 0 || p.dueDate >= start)).reduce((t, p) => t + p.amount, 0)
  })
  // La plata de hoy ya incluye lo cobrado y pagado hoy: en la primera semana no se cuenta otra vez.
  const already = (perWeek: number, done: number) => (cash === null ? 0 : Math.min(Math.max(0, done), Math.round(perWeek / 7)))
  const run = (sales: number, fiado: number[]) => {
    let balance = cash ?? 0
    return starts.map((start, i) => {
      const inflow = sales + fiado[i] - (i === 0 ? already(sales, todayIn.sales) : 0)
      const outflow = usual + committed[i] - (i === 0 ? already(usual, todayOut._sum.amount ?? 0) : 0)
      balance += inflow - outflow
      return { start, inflow, fiado: fiado[i], committed: committed[i], outflow, balance }
    })
  }
  const summary = (list: ReturnType<typeof run>) => {
    const lowest = list.reduce((min, w) => (w.balance < min.balance ? w : min))
    const short = list.findIndex((w) => w.balance < 0)
    return { end: list[WEEKS - 1].balance, lowest: lowest.balance, short: short < 0 ? null : { week: short, start: list[short].start, missing: -lowest.balance } }
  }
  const salesWeek = average(past.map((w) => w.sales))
  const expectedFiado = recovered(average(past.map((w) => w.payments)))
  const weeks = run(salesWeek, expectedFiado)
  const fiadoIn = expectedFiado.reduce((t, n) => t + n, 0)
  const extra = Math.max(0, outlook.fiadoTotal - fiadoIn)
  return {
    cash,
    weeks,
    /** Fiado que el pronóstico espera recuperar en las 4 semanas. */
    fiadoIn,
    fiadoTotal: outlook.fiadoTotal,
    expected: summary(weeks),
    /** Si todas las semanas fueran como las dos más flojas de las últimas 4. */
    slow: summary(run(weakest(past.map((w) => w.sales)), recovered(weakest(past.map((w) => w.payments))))),
    /** Si además pagaran, de a poco, todo lo que hoy deben. Null si no cambia nada. */
    paidUp: extra > 0 ? summary(run(salesWeek, expectedFiado.map((n) => n + Math.round(extra / WEEKS)))) : null,
  }
}

export type CashForecast = NonNullable<Awaited<ReturnType<typeof getCashForecast>>>
