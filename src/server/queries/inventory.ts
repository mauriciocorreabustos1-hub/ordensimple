import "server-only"
import { productCodes } from "@/lib/barcodes"
import { OPEN_LOTS } from "@/lib/lots"
import { db } from "@/lib/db"
import { addDays, startOfDay, startOfMonth, toDateKey } from "@/lib/dates"
import { daysOfStock, suggestedOrder } from "@/lib/restock"
import { onTheWay } from "@/server/queries/purchase-orders"
import { demandSince } from "@/server/queries/stock-demand"

export type StockState = "ok" | "low" | "out"

export function stockStateOf(p: { stock: number; minStock: number }): StockState {
  if (p.stock <= 0) return "out"
  if (p.stock <= p.minStock) return "low"
  return "ok"
}

export async function getInventory(businessId: string, timezone: string, now = new Date()) {
  const since = addDays(startOfDay(now, timezone), -29, timezone)

  const monthStart = startOfMonth(now, timezone)
  const expiryLimit = addDays(startOfDay(now, timezone), 8, timezone)

  const [products, { direct: soldById, demand }, movements, waste, coming] = await Promise.all([
    db.product.findMany({
      where: { businessId, active: true, isService: false },
      select: { id: true, name: true, sku: true, stock: true, minStock: true, cost: true, price: true, trackStock: true, saleUnit: true, expiresAt: true, lots: { ...OPEN_LOTS, select: { id: true, code: true, remaining: true, expiresAt: true } }, createdAt: true, _count: { select: { comboItems: true } }, barcodes: { select: { code: true } } },
      orderBy: { name: "asc" },
    }),
    demandSince(businessId, since),
    db.inventoryMovement.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        type: true,
        quantity: true,
        reason: true,
        createdAt: true,
        product: { select: { name: true, saleUnit: true } },
        createdBy: { select: { name: true } },
      },
    }),
    // Merma del mes (vencidos, dañados, perdidos…), valorizada al costo.
    db.inventoryMovement.findMany({
      where: { businessId, type: "WASTE", createdAt: { gte: monthStart } },
      select: { quantity: true, unitCost: true, reason: true },
    }),
    onTheWay(businessId),
  ])

  const tracked = products.filter((p) => p.trackStock)

  const items = tracked.map((p) => {
    const sold30 = demand.get(p.id) ?? 0
    const ordered = coming.get(p.id) ?? 0
    return { ...p, state: stockStateOf(p), sold30, ordered, daysLeft: daysOfStock({ stock: p.stock, sold30 }), suggested: suggestedOrder({ ...p, sold30 }, ordered) }
  })
  // Lo más urgente primero: agotado que se vende, luego lo que alcanza para menos días.
  const restock = items
    .filter((p) => p.state !== "ok" || p.suggested > 0)
    .sort((a, b) => Number(b.suggested > 0) - Number(a.suggested > 0) || (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || a.stock - b.stock)

  const value = tracked.reduce((s, p) => s + Math.max(0, p.stock) * p.cost, 0)
  const valueAtPrice = tracked.reduce((s, p) => s + Math.max(0, p.stock) * p.price, 0)

  const topSellers = products
    .map((p) => ({ id: p.id, name: p.name, saleUnit: p.saleUnit, qty: soldById.get(p.id)?.qty ?? 0, revenue: soldById.get(p.id)?.revenue ?? 0 }))
    .filter((p) => p.qty > 0)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5)

  // Productos con stock que no se vendieron en 30 días: dinero inmovilizado.
  const idle = items
    // Lo recién agregado todavía no alcanza a venderse: no cuenta como parado.
    .filter((p) => p.stock > 0 && p.sold30 === 0 && p.createdAt < since)
    .map((p) => ({ id: p.id, name: p.name, saleUnit: p.saleUnit, stock: p.stock, value: p.stock * p.cost }))
    .sort((a, b) => b.value - a.value)

  const wasteByReason = new Map<string, { units: number; cost: number }>()
  for (const w of waste) {
    const key = w.reason || "Merma"
    const r = wasteByReason.get(key) ?? { units: 0, cost: 0 }
    r.units += -w.quantity
    r.cost += -w.quantity * w.unitCost
    wasteByReason.set(key, r)
  }

  // Lo que vence en los próximos 7 días (o ya venció) y todavía tiene stock.
  const expiring = products
    .filter((p) => !p.trackStock || p.stock > 0)
    // Con lotes, cada fecha va por separado y con lo que queda de ese lote.
    .flatMap((p): { p: typeof p; lotId: string | null; code: string | null; stock: number; expiresAt: Date | null }[] => (p.lots.length ? p.lots.map((l) => ({ p, lotId: l.id, code: l.code, stock: l.remaining, expiresAt: l.expiresAt })) : [{ p, lotId: null, code: null, stock: Math.max(0, p.stock), expiresAt: p.expiresAt }]))
    .flatMap(({ p, expiresAt, ...x }) => (expiresAt && expiresAt < expiryLimit ? [{ ...x, id: p.id, name: p.name, saleUnit: p.saleUnit, expiresAt }] : []))
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())

  return {
    items,
    waste: {
      cost: [...wasteByReason.values()].reduce((s, r) => s + r.cost, 0),
      units: [...wasteByReason.values()].reduce((s, r) => s + r.units, 0),
      byReason: [...wasteByReason.entries()].map(([reason, r]) => ({ reason, ...r })).sort((a, b) => b.cost - a.cost),
    },
    expiring,
    untrackedCount: products.length - tracked.length,
    value,
    valueAtPrice,
    restock,
    low: items.filter((p) => p.state === "low"),
    out: items.filter((p) => p.state === "out"),
    topSellers,
    idle,
    idleValue: idle.reduce((s, p) => s + p.value, 0),
    movements,
    productOptions: products.filter((p) => !p._count.comboItems).map((p) => ({ id: p.id, name: p.name, codes: productCodes(p), stock: p.stock, trackStock: p.trackStock, saleUnit: p.saleUnit, lots: p.lots.map((l) => ({ id: l.id, code: l.code, remaining: l.remaining, date: toDateKey(l.expiresAt, timezone) })) })),
    /** Para pedir, transformar y armar combos: con costo, precio y medida. */
    pickable: products.filter((p) => !p._count.comboItems).map((p) => ({ id: p.id, name: p.name, codes: productCodes(p), stock: p.stock, saleUnit: p.saleUnit, cost: p.cost, price: p.price })),
    // Para "Consultar producto": todo lo que se quiere saber al escanear algo.
    lookup: products.map((p) => ({
      id: p.id,
      name: p.name,
      codes: productCodes(p),
      price: p.price,
      cost: p.cost,
      stock: p.stock,
      saleUnit: p.saleUnit,
      minStock: p.minStock,
      trackStock: p.trackStock,
      expiresAt: p.expiresAt,
      sold30: demand.get(p.id) ?? 0,
    })),
  }
}
