import "server-only"
import { db } from "@/lib/db"
import { totalsBetween } from "@/server/queries/aggregates"
import { CASH_OUT, paidIn } from "@/server/queries/cash"
import { getIncomeStatement } from "@/server/queries/results"

/**
 * Las cinco cifras que se suelen confundir, con la misma definición que sus secciones:
 * ventas (todo lo vendido, incluso fiado), cobrado (lo que entró por ventas y abonos), gastos (los del período, aunque
 * se paguen después), flujo de caja (entró menos salió, con aportes y retiros del dueño) y utilidad (Resultados).
 */
export async function getMoneySummary(businessId: string, from: Date, to: Date, vatRate: number | null, withProfit: boolean) {
  const date = { gte: from, lt: to }
  const [totals, cashSales, payments, paid, owner, income] = await Promise.all([
    totalsBetween(businessId, from, to),
    db.sale.aggregate({ where: { businessId, date, paymentMethod: { not: "FIADO" } }, _sum: { total: true } }),
    db.customerPayment.aggregate({ where: { businessId, date }, _sum: { amount: true } }),
    db.expense.aggregate({ where: { businessId, ...paidIn(date) }, _sum: { amount: true } }),
    db.ownerWithdrawal.groupBy({ by: ["kind"], where: { businessId, date, kind: { in: [...CASH_OUT, "DEPOSIT"] } }, _sum: { amount: true } }),
    withProfit ? getIncomeStatement(businessId, from, to, vatRate) : Promise.resolve(null),
  ])
  const ownerSum = (kind: string) => owner.find((o) => o.kind === kind)?._sum.amount ?? 0
  const collected = (cashSales._sum.total ?? 0) + (payments._sum.amount ?? 0)
  return {
    sales: totals.sales,
    salesCount: totals.salesCount,
    collected,
    expenses: totals.expenses,
    cashFlow: collected + ownerSum("DEPOSIT") - (paid._sum.amount ?? 0) - CASH_OUT.reduce((s, k) => s + ownerSum(k), 0) - totals.cardFees,
    profit: income?.statement.profit ?? null,
    /** Sin costos anotados, la utilidad sale inflada: hay que decirlo. */
    costKnown: income ? income.statement.costMethod !== "none" || totals.sales === 0 : true,
  }
}

export type MoneySummary = Awaited<ReturnType<typeof getMoneySummary>>
