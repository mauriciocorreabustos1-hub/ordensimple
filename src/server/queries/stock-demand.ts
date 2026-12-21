import "server-only"
import { db } from "@/lib/db"

/**
 * Cuánto salió de cada producto desde una fecha: lo vendido solo, lo que salió dentro de combos y lo que se usó para
 * transformarlo en otros. Sin esto, algo que solo se vende en combos parecería parado.
 */
export async function demandSince(businessId: string, since: Date) {
  const [sold, combos, used] = await Promise.all([
    db.saleItem.groupBy({
      by: ["productId"],
      where: { productId: { not: null }, sale: { businessId, date: { gte: since } } },
      _sum: { quantity: true, subtotal: true },
    }),
    db.comboItem.findMany({ where: { businessId }, select: { comboId: true, productId: true, quantity: true } }),
    db.transformation.groupBy({ by: ["sourceId"], where: { businessId, undoneAt: null, sourceId: { not: null }, createdAt: { gte: since } }, _sum: { quantity: true } }),
  ])
  /** Lo que se vendió con su nombre (para los más vendidos). */
  const direct = new Map(sold.map((s) => [s.productId!, { qty: s._sum.quantity ?? 0, revenue: s._sum.subtotal ?? 0 }]))
  const demand = new Map([...direct].map(([id, s]) => [id, s.qty]))
  const add = (id: string, qty: number) => demand.set(id, Math.round(((demand.get(id) ?? 0) + qty) * 1000) / 1000)
  for (const c of combos) {
    const qty = direct.get(c.comboId)?.qty
    if (qty) add(c.productId, qty * c.quantity)
  }
  for (const u of used) add(u.sourceId!, u._sum.quantity ?? 0)
  return { direct, demand }
}
