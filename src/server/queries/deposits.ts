import "server-only"
import { db } from "@/lib/db"
import { applyMoves } from "@/lib/split-payment"
import { splitMoves } from "@/server/split-payment"
import { reconcileDeposits } from "@/lib/deposits"
import { cardFeesBetween } from "@/server/queries/card-fees"

/** Lo cobrado por cada medio (ventas y abonos de fiado) contra los depósitos anotados del período. */
export async function getReconciliation(businessId: string, from: Date, to: Date) {
  const where = { businessId, date: { gte: from, lt: to } }
  const [sales, payments, fee, deposits, moves] = await Promise.all([
    db.sale.groupBy({ by: ["paymentMethod"], where: { ...where, paymentMethod: { not: "FIADO" } }, _sum: { total: true } }),
    db.customerPayment.groupBy({ by: ["paymentMethod"], where: { ...where, paymentMethod: { in: ["DEBIT", "CREDIT", "TRANSFER", "OTHER"] } }, _sum: { amount: true } }),
    cardFeesBetween(businessId, from, to),
    db.paymentDeposit.findMany({ where, orderBy: { date: "desc" }, select: { id: true, channel: true, amount: true, date: true, note: true } }),
    splitMoves(businessId, from, to),
  ])
  const collected = [...applyMoves(sales.map((s) => ({ method: s.paymentMethod, total: s._sum.total ?? 0, count: 0 })), moves).map((s) => ({ method: s.method as string, total: s.total })), ...payments.map((p) => ({ method: p.paymentMethod as string, total: p._sum.amount ?? 0 }))]
  return { rows: reconcileDeposits(collected, fee, deposits), deposits }
}
