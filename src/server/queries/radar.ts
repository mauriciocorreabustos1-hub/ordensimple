import "server-only"
import type { Plan } from "@/generated/prisma/enums"
import { expiringQuantity, OPEN_LOTS } from "@/lib/lots"
import { db } from "@/lib/db"
import { addDays, startOfDay, startOfMonth, toDateKey, zonedParts } from "@/lib/dates"
import { FORECAST_WEEKS, forecastMonth, roundForecast, type DaySales } from "@/lib/forecast"
import { canUseFeature } from "@/lib/plans"
import { budgetAlert, cashRiskAlert, debtAlert, expiryAlert, fixedPendingAlert, idleStockAlerts, lossAlert, marginAlerts, payableAlerts, salesDropAlert, sortAlerts, stockAlerts, type RadarAlert } from "@/lib/radar"
import { projectProfit } from "@/lib/income-statement"
import { vatInfo } from "@/lib/vat"
import { getIncomeStatement } from "@/server/queries/results"
import { getCashOnHand } from "@/server/queries/cashflow"
import { getMoneySummary } from "@/server/queries/money"
import { demandSince } from "@/server/queries/stock-demand"
import { seriesBetween, totalsBetween } from "@/server/queries/aggregates"
import { getOverdueDebtors, type OverdueDebtor } from "@/server/queries/fiado"
import { fixedDueBefore } from "@/server/fixed-expenses"
import { expensesByCategory } from "@/server/queries/records"
import { payablesDueBefore } from "@/server/queries/payables"

const DAY = 86_400_000

/** Cómo viene el mes: lo que va, cuánto se espera vender y gastar, y el mes pasado para comparar. */
export async function getForecast(businessId: string, timezone: string, now = new Date()) {
  const today = startOfDay(now, timezone)
  const tomorrow = addDays(today, 1, timezone)
  const monthStart = startOfMonth(now, timezone)
  const nextMonth = startOfMonth(now, timezone, 1)
  const prevStart = startOfMonth(now, timezone, -1)
  const first = await db.sale.findFirst({ where: { businessId }, orderBy: { date: "asc" }, select: { date: true } })
  if (!first) return null
  // Solo desde que el negocio empezó a anotar: los días anteriores no son días sin ventas.
  const start = new Date(Math.max(addDays(today, -7 * FORECAST_WEEKS, timezone).getTime(), startOfDay(first.date, timezone).getTime()))
  const [series, month, todayTotals, previous] = await Promise.all([
    seriesBetween(businessId, start, today, timezone, "day"),
    totalsBetween(businessId, monthStart, tomorrow),
    totalsBetween(businessId, today, tomorrow),
    totalsBetween(businessId, prevStart, monthStart),
  ])
  const weekdayOf = (d: Date) => {
    const p = zonedParts(d, timezone)
    return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()
  }
  const history: DaySales[] = []
  for (let d = start; d < today; d = addDays(d, 1, timezone)) history.push({ weekday: weekdayOf(d), sales: series.sales.get(toDateKey(d, timezone)) ?? 0 })
  const daysAfterToday = Math.max(0, Math.round((nextMonth.getTime() - tomorrow.getTime()) / DAY))
  const sales = forecastMonth(history, month.sales, { weekday: weekdayOf(now), sales: todayTotals.sales }, daysAfterToday)
  // Los gastos no siguen los días de la semana (arriendo, sueldos): se espera, al menos, lo del mes pasado si fue un mes completo.
  const expenses = previous.expenses > 0 && first.date <= prevStart ? Math.max(month.expenses, previous.expenses) : null
  // Si el negocio empezó a anotar a mitad del mes pasado, ese mes no sirve para comparar.
  const previousComplete = first.date < addDays(prevStart, 1, timezone)
  let profit: number | null = null
  if (sales && previousComplete) {
    const business = await db.business.findUnique({ where: { id: businessId }, select: { country: true, settings: { select: { chargesVat: true } } } })
    const vatRate = business?.settings?.chargesVat ? (vatInfo(business.country)?.rate ?? null) : null
    const [current, before] = await Promise.all([getIncomeStatement(businessId, monthStart, tomorrow, vatRate), getIncomeStatement(businessId, prevStart, monthStart, vatRate)])
    profit = projectProfit(current.statement, before.statement, sales.total)
  }
  return { sales, expenses, /** Utilidad estimada al cierre; null si faltan costos o un mes completo. */ profit, month, previous, daysAfterToday, previousComplete }
}

export type MonthForecast = NonNullable<Awaited<ReturnType<typeof getForecast>>>

/**
 * OrdenRadar de un negocio. Con el plan Gratis avisa de stock, vencimientos y fiado; las alertas de ventas, márgenes,
 * resultado y proveedores son de Pro, igual que los consejos y las secciones de donde salen.
 */
export async function getRadar(
  { businessId, timezone, currency, plan, fiadoDays }: { businessId: string; timezone: string; currency: string; plan: Plan; fiadoDays: number },
  now = new Date(),
): Promise<{ alerts: RadarAlert[]; forecast: MonthForecast | null; debtors: OverdueDebtor[] }> {
  const pro = canUseFeature(plan, "tips")
  const today = startOfDay(now, timezone)
  const weekAgo = addDays(today, -7, timezone)
  const fiveWeeksAgo = addDays(today, -35, timezone)
  const [products, { demand }, debtors, payables, lastWeek, week, weeks, firstSale, forecast, fixed, budgets, onHand] = await Promise.all([
    db.product.findMany({
      where: { businessId, active: true },
      select: { id: true, name: true, stock: true, minStock: true, trackStock: true, isService: true, price: true, cost: true, saleUnit: true, createdAt: true, expiresAt: true, lots: OPEN_LOTS },
    }),
    demandSince(businessId, addDays(today, -29, timezone)),
    canUseFeature(plan, "customers") ? getOverdueDebtors(businessId, fiadoDays, now) : Promise.resolve([]),
    canUseFeature(plan, "suppliers") ? payablesDueBefore(businessId, addDays(today, 8, timezone)) : Promise.resolve([]),
    canUseFeature(plan, "suppliers") ? getMoneySummary(businessId, weekAgo, today, null, false) : Promise.resolve(null),
    pro ? totalsBetween(businessId, weekAgo, today) : Promise.resolve(null),
    pro ? totalsBetween(businessId, fiveWeeksAgo, weekAgo) : Promise.resolve(null),
    db.sale.findFirst({ where: { businessId }, orderBy: { date: "asc" }, select: { date: true } }),
    pro ? getForecast(businessId, timezone, now) : Promise.resolve(null),
    fixedDueBefore(businessId, addDays(today, 8, timezone), timezone),
    db.expenseCategory.findMany({ where: { businessId, monthlyBudget: { gt: 0 } }, select: { id: true, name: true, monthlyBudget: true } }),
    canUseFeature(plan, "balance")
      ? db.businessSettings.findUnique({ where: { businessId }, select: { openingCash: true, openingCashAt: true } }).then((s) => (s ? getCashOnHand(businessId, s) : null))
      : Promise.resolve(null),
  ])
  const nextMonth = startOfMonth(now, timezone, 1)
  const spent = budgets.length ? new Map((await expensesByCategory(businessId, startOfMonth(now, timezone), nextMonth)).map((c) => [c.id, c.total])) : new Map<string, number>()
  const goods = products.map((p) => ({ ...p, sold30: demand.get(p.id) ?? 0 }))
  const daysTo = (d: Date) => Math.round((startOfDay(d, timezone).getTime() - today.getTime()) / DAY)
  const toPay = (p: (typeof payables)[number]) => ({ name: p.supplier?.name ?? p.description, amount: p.amount, days: -daysTo(p.dueDate) })

  const alerts = sortAlerts([
    week && weeks && firstSale && firstSale.date <= fiveWeeksAgo ? salesDropAlert(week.sales, weeks.sales, weeks.salesCount, currency) : null,
    forecast?.sales && forecast.expenses !== null ? lossAlert(roundForecast(forecast.sales.total), forecast.expenses, currency, forecast.profit === null ? null : roundForecast(forecast.profit)) : null,
    ...stockAlerts(
      goods.filter((p) => p.trackStock && !p.isService),
      currency,
    ),
    ...payableAlerts(payables.filter((p) => p.dueDate < today).map(toPay), payables.filter((p) => p.dueDate >= today && p.dueDate < addDays(today, 4, timezone)).map(toPay), currency),
    lastWeek ? cashRiskAlert([...payables, ...fixed].reduce((s, p) => s + p.amount, 0), lastWeek.collected, currency, onHand) : null,
    ...idleStockAlerts(
      goods.filter((p) => p.trackStock && !p.isService).map((p) => ({ ...p, age: Math.floor((now.getTime() - p.createdAt.getTime()) / DAY) })),
      currency,
    ),
    fixedPendingAlert(
      fixed.filter((f) => !f.automatic && f.dueDate < addDays(today, 1, timezone)).map((f) => ({ name: f.description, amount: f.amount })),
      currency,
    ),
    budgetAlert(
      budgets.map((b) => ({ name: b.name, spent: spent.get(b.id) ?? 0, budget: b.monthlyBudget! })),
      Math.round((nextMonth.getTime() - today.getTime()) / DAY) - 1,
      currency,
    ),
    debtAlert(debtors, fiadoDays, currency),
    ...(pro ? marginAlerts(goods, currency) : []),
    expiryAlert(
      goods
        .filter((p) => p.expiresAt && p.expiresAt < addDays(today, 8, timezone) && (!p.trackStock || p.stock > 0))
        .map((p) => ({ name: p.name, days: daysTo(p.expiresAt!), value: p.trackStock ? Math.round(expiringQuantity(p, addDays(today, 8, timezone)) * p.cost) : 0 }))
        .sort((a, b) => a.days - b.days),
      currency,
    ),
  ])
  return { alerts, forecast, debtors }
}
