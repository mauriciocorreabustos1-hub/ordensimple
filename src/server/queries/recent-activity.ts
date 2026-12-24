import "server-only"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { toDateKey } from "@/lib/dates"
import { PAYMENT_LABEL } from "@/lib/constants"

export type RecentActivity = { id: string; kind: "sale" | "return" | "expense" | "payment" | "change"; title: string; who: string | null; at: Date; href: string }

/** Lo último que pasó en el negocio: ventas, gastos, abonos y cambios del historial. Solo para el dueño y los administradores. */
export async function getRecentActivity(businessId: string, timezone: string, currency: string, take = 6): Promise<RecentActivity[]> {
  const last = { where: { businessId }, orderBy: { createdAt: "desc" as const }, take }
  const [sales, expenses, payments, changes] = await Promise.all([
    db.sale.findMany({ ...last, select: { id: true, total: true, paymentMethod: true, returnOfId: true, date: true, createdAt: true, createdBy: { select: { name: true } } } }),
    db.expense.findMany({ ...last, select: { id: true, description: true, amount: true, automatic: true, date: true, createdAt: true, createdBy: { select: { name: true } } } }),
    // El abono que se paga al llevarse una venta fiada ya se ve con esa venta.
    db.customerPayment.findMany({ ...last, where: { businessId, saleId: null }, select: { id: true, amount: true, customerId: true, createdAt: true, createdById: true, customer: { select: { name: true } } } }),
    db.activityLog.findMany({ ...last, select: { id: true, summary: true, userName: true, createdAt: true } }),
  ])
  const ids = [...new Set(payments.flatMap((p) => p.createdById ?? []))]
  const names = new Map(ids.length ? (await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]) : [])
  const money = (n: number) => formatMoney(n, currency)
  const day = (path: string, d: Date) => `${path}?desde=${toDateKey(d, timezone)}&hasta=${toDateKey(d, timezone)}`
  return [
    ...sales.map((s): RecentActivity => ({
      id: s.id,
      kind: s.returnOfId ? "return" : "sale",
      title: s.returnOfId ? `Devolución de ${money(-s.total)}` : `Venta de ${money(s.total)}, ${PAYMENT_LABEL[s.paymentMethod].toLowerCase()}`,
      who: s.createdBy?.name ?? null,
      at: s.createdAt,
      href: day("/dashboard/ventas", s.date),
    })),
    ...expenses.map((e): RecentActivity => ({ id: e.id, kind: "expense", title: `Gasto de ${money(e.amount)}: ${e.description}`, who: e.automatic ? "Gasto fijo automático" : (e.createdBy?.name ?? null), at: e.createdAt, href: day("/dashboard/gastos", e.date) })),
    ...payments.map((p): RecentActivity => ({ id: p.id, kind: "payment", title: `${p.customer.name} abonó ${money(p.amount)}`, who: names.get(p.createdById ?? "") ?? null, at: p.createdAt, href: `/dashboard/clientes/${p.customerId}` })),
    ...changes.map((c): RecentActivity => ({ id: c.id, kind: "change", title: c.summary, who: c.userName, at: c.createdAt, href: "/dashboard/configuracion?seccion=historial" })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, take)
}
