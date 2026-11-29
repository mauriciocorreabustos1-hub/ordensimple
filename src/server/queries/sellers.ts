import "server-only"
import { db } from "@/lib/db"
import { commissionState } from "@/lib/sellers"
import { getSellerProgram } from "@/server/sellers"

/** Clientes de un vendedor con su estado: se registró, usa la app o paga el plan. */
async function clientsOf(sellerId: string) {
  const rows = await db.business.findMany({
    where: { sellerId },
    orderBy: { sellerAssignedAt: "desc" },
    take: 300,
    select: {
      id: true,
      name: true,
      plan: true,
      sellerAssignedAt: true,
      _count: { select: { sales: true } },
      subscriptions: { where: { status: { in: ["authorized", "paused"] } }, select: { plan: true, amount: true }, take: 1 },
    },
  })
  return rows.map((b) => ({
    id: b.id,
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
  const rows = await Promise.all(
    sellers.map(async (s) => {
      const clients = await clientsOf(s.id)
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
    }),
  )
  return { program, sellers: rows }
}

/** Portal del vendedor (/vendedor): lo suyo, buscado por el correo con que entra. */
export async function getSellerPortal(email: string, now = new Date()) {
  const seller = await db.seller.findUnique({
    where: { email: email.toLowerCase() },
    include: { commissions: { orderBy: { chargedAt: "desc" }, take: 200, include: { business: { select: { name: true } } } } },
  })
  if (!seller) return null
  const [program, clients] = await Promise.all([getSellerProgram(), clientsOf(seller.id)])
  return {
    seller: { name: seller.name, code: seller.code, active: seller.active },
    program,
    clients,
    totals: totals(seller.commissions, now),
    commissions: seller.commissions.map((c) => ({
      id: c.id,
      business: c.business.name,
      paidAmount: c.paidAmount,
      percent: c.percent,
      amount: c.amount,
      chargedAt: c.chargedAt,
      availableAt: c.availableAt,
      state: commissionState(c, now),
    })),
  }
}
