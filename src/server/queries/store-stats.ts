import "server-only"
import { db } from "@/lib/db"
import { addDays } from "@/lib/dates"

/** Cómo le va a la tienda online en los últimos días: visitas, pasos hasta comprar, pedidos y reservas reales. */
export async function getStoreStats(businessId: string, timezone: string, days = 30) {
  const since = addDays(new Date(), -days, timezone)
  const where = { businessId, createdAt: { gte: since } }
  const [steps, sources, viewed, orders, bookings] = await Promise.all([
    db.$queryRaw<{ kind: string; people: number }[]>`
      SELECT kind::text AS kind, COUNT(DISTINCT visitor)::int AS people FROM store_event
      WHERE "businessId" = ${businessId} AND "createdAt" >= ${since} GROUP BY kind`,
    db.storeEvent.groupBy({ by: ["source"], where: { ...where, kind: "VIEW" }, _count: { _all: true }, orderBy: { _count: { source: "desc" } }, take: 6 }),
    db.storeEvent.groupBy({ by: ["productId"], where: { ...where, kind: "PRODUCT", productId: { not: null } }, _count: { _all: true }, orderBy: { _count: { productId: "desc" } }, take: 8 }),
    db.webOrder.aggregate({ where: { ...where, table: null, status: { not: "CANCELLED" } }, _count: { _all: true }, _sum: { total: true } }),
    db.appointment.count({ where: { ...where, source: "ONLINE", status: { notIn: ["CANCELLED"] } } }),
  ])
  const people = (kind: string) => steps.find((s) => s.kind === kind)?.people ?? 0
  const names = new Map((await db.product.findMany({ where: { businessId, id: { in: viewed.map((v) => v.productId!) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]))
  const visits = people("VIEW")
  const done = orders._count._all + bookings
  return {
    days,
    visits,
    product: people("PRODUCT"),
    cart: people("CART"),
    checkout: people("CHECKOUT"),
    orders: orders._count._all,
    sold: orders._sum.total ?? 0,
    bookings,
    /** Pedidos y reservas por cada 100 visitas. Null si hay muy pocas visitas para que diga algo. */
    conversion: visits >= 20 ? Math.min(100, Math.round((done / visits) * 1000) / 10) : null,
    sources: sources.map((s) => ({ source: s.source ?? "directo", count: s._count._all })),
    viewed: viewed.flatMap((v) => (names.has(v.productId!) ? [{ name: names.get(v.productId!)!, count: v._count._all }] : [])),
  }
}
export type StoreStats = Awaited<ReturnType<typeof getStoreStats>>
