import "server-only"
import { db } from "@/lib/db"
import { commissionState } from "@/lib/sellers"
import { getSellerProgram } from "@/server/sellers"

/** Clientes de cada vendedor con su estado: se registró, usa la app o paga el plan. En una consulta para todos. */
async function clientsBySeller(sellerIds: string[]) {
  const rows = await db.business.findMany({
    where: { sellerId: { in: sellerIds } },
    orderBy: { sellerAssignedAt: "desc" },
    take: 2000,
    select: {
      id: true,
      sellerId: true,
      name: true,
      sellerAssignedAt: true,
      _count: { select: { sales: true } },
      subscriptions: { where: { status: { in: ["authorized", "paused"] } }, select: { plan: true, amount: true }, take: 1 },
    },
  })
  return rows.map((b) => ({
    id: b.id,
    sellerId: b.sellerId,
    name: b.name,
    since: b.sellerAssignedAt,
    status: b.subscriptions.length ? ("paga" as const) : b._count.sales > 0 ? ("usa" as const) : ("registrado" as const),
    planName: b.subscriptions[0]?.plan ?? null,
  }))
}

function totals(rows: { status: "PENDING" | "PAID" | "VOID"; availableAt: Date; amount: number }[], now: Date) {
  const t = { pending: 0, available: 0, paid: 0 }
  for (const c of rows) {
    const s = commissionState(c, now)
    if (s === "PENDING") t.pending += c.amount
    else if (s === "AVAILABLE") t.available += c.amount
    else if (s === "PAID") t.paid += c.amount
  }
  return t
}

/** Administración, sección Vendedores. */
export async function getSellersAdmin(now = new Date()) {
  const [program, sellers] = await Promise.all([
    getSellerProgram(),
    db.seller.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        commissions: { orderBy: { chargedAt: "desc" }, take: 200, include: { business: { select: { name: true } } } },
      },
    }),
  ])
  const allClients = await clientsBySeller(sellers.map((s) => s.id))
  const rows = sellers.map((s) => {
      const clients = allClients.filter((c) => c.sellerId === s.id)
      return {
        id: s.id,
        name: s.name,
        email: s.email,
        phone: s.phone,
        code: s.code,
        active: s.active,
        clients,
        paying: clients.filter((c) => c.status === "paga").length,
        totals: totals(s.commissions, now),
        commissions: s.commissions.map((c) => ({
          id: c.id,
          business: c.business.name,
          plan: c.plan,
          paidAmount: c.paidAmount,
          percent: c.percent,
          amount: c.amount,
          chargedAt: c.chargedAt,
          availableAt: c.availableAt,
          state: commissionState(c, now),
          note: c.note,
        })),
      }
    })
  return { program, sellers: rows }
}

/** Portal del vendedor (/vendedor): lo suyo, buscado por el correo con que entra. */
export async function getSellerPortal(email: string, now = new Date()) {
  const seller = await db.seller.findUnique({
    where: { email: email.toLowerCase() },
    include: { commissions: { orderBy: { chargedAt: "desc" }, take: 500, include: { business: { select: { name: true } } } } },
  })
  if (!seller) return null
  const program = await getSellerProgram()
  const businesses = await db.business.findMany({
    where: { sellerId: seller.id },
    orderBy: { sellerAssignedAt: "desc" },
    take: 300,
    select: {
      id: true,
      name: true,
      sellerAssignedAt: true,
      _count: { select: { sales: true } },
      subscriptions: { where: { status: { in: ["authorized", "paused"] } }, orderBy: { createdAt: "desc" }, select: { plan: true, amount: true, fullAmount: true, nextPaymentAt: true, status: true }, take: 1 },
    },
  })
  const live = seller.commissions.filter((c) => c.status !== "VOID")
  const clients = businesses.map((b) => {
    const mine = live.filter((c) => c.businessId === b.id)
    const sub = b.subscriptions[0]
    const payments = mine.length
    const left = Math.max(0, program.commissionPayments - payments)
    // El próximo cobro y lo que le dejaría (al precio normal si ya pasó el primer mes).
    const nextAmount = sub && left > 0 ? Math.round(((sub.fullAmount ?? sub.amount) * program.commissionPercent) / 100) : null
    return {
      id: b.id,
      name: b.name,
      since: b.sellerAssignedAt,
      status: sub ? ("paga" as const) : b._count.sales > 0 ? ("usa" as const) : ("registrado" as const),
      paused: sub?.status === "paused",
      planName: sub?.plan ?? null,
      payments,
      earned: mine.reduce((t, c) => t + c.amount, 0),
      nextPaymentAt: sub && left > 0 ? sub.nextPaymentAt : null,
      nextAmount,
    }
  })

  // Ganancias de los últimos 6 meses, por mes del cobro (hora de Chile).
  const monthKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit" })
  const months: { key: string; label: string; amount: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 15)
    months.push({ key: monthKey(d), label: d.toLocaleDateString("es-CL", { month: "short" }).replace(".", ""), amount: 0 })
  }
  for (const c of live) {
    const m = months.find((x) => x.key === monthKey(c.chargedAt))
    if (m) m.amount += c.amount
  }

  // Pagos recibidos: comisiones pagadas agrupadas por el día en que se marcaron.
  const payoutMap = new Map<string, { date: Date; amount: number; count: number }>()
  for (const c of seller.commissions) {
    if (c.status !== "PAID" || !c.paidAt) continue
    const k = c.paidAt.toISOString().slice(0, 10)
    const p = payoutMap.get(k) ?? { date: c.paidAt, amount: 0, count: 0 }
    p.amount += c.amount
    p.count++
    payoutMap.set(k, p)
  }
  const waiting = live.filter((c) => commissionState(c, now) === "PENDING").sort((x, y) => x.availableAt.getTime() - y.availableAt.getTime())
  // Lo que viene: comisiones de los próximos cobros de clientes que pagan.
  const upcoming = clients.reduce((t, c) => t + (c.nextAmount ?? 0), 0)

  return {
    seller: { name: seller.name, code: seller.code, active: seller.active },
    program,
    clients,
    totals: totals(seller.commissions, now),
    nextRelease: waiting[0] ? { date: waiting[0].availableAt, amount: waiting.filter((c) => c.availableAt.getTime() === waiting[0].availableAt.getTime()).reduce((t, c) => t + c.amount, 0) } : null,
    upcoming,
    months,
    payouts: [...payoutMap.values()].sort((x, y) => y.date.getTime() - x.date.getTime()),
    commissions: seller.commissions.map((c) => ({
      id: c.id,
      business: c.business.name,
      paidAmount: c.paidAmount,
      percent: c.percent,
      amount: c.amount,
      chargedAt: c.chargedAt,
      availableAt: c.availableAt,
      paidAt: c.paidAt,
      state: commissionState(c, now),
    })),
  }
}
