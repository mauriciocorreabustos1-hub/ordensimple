import { allowsDecimals, roundQuantity } from "@/lib/units"

// Cuánto pedir de cada producto, según lo que se vendió en 30 días y el stock mínimo. Solo cuentas, sin base de datos.

/** Días de venta que debe cubrir cada pedido. */
export const COVER_DAYS = 14
/** Con menos de estos días de stock al ritmo actual, conviene pedir. */
export const REORDER_DAYS = 7

export type RestockItem = { stock: number; minStock: number; sold30: number; saleUnit: string }

/** Para cuántos días alcanza el stock al ritmo del último mes. Null si no se ha vendido. */
export function daysOfStock(p: Pick<RestockItem, "stock" | "sold30">) {
  if (p.sold30 <= 0) return null
  return Math.max(0, Math.floor(p.stock / (p.sold30 / 30)))
}

/**
 * Cantidad sugerida: lo que se vende en dos semanas más el stock mínimo, menos lo que queda y lo que ya viene en camino.
 * 0 si todavía no hace falta pedir. Por unidad se redondea hacia arriba; por kilo, litro o metro, a la décima.
 */
export function suggestedOrder(p: RestockItem, onTheWay = 0) {
  const stock = Math.max(0, p.stock)
  const days = daysOfStock(p)
  const needed = stock + onTheWay <= p.minStock || (days !== null && (stock + onTheWay) / (p.sold30 / 30) < REORDER_DAYS)
  // Sin ventas ni mínimo no hay con qué sugerir una cantidad.
  if (!needed || (p.sold30 <= 0 && p.minStock <= 0)) return 0
  const missing = (p.sold30 / 30) * COVER_DAYS + p.minStock - stock - onTheWay
  if (missing <= 0) return 0
  return allowsDecimals(p.saleUnit) ? Math.max(0.1, roundQuantity(Math.ceil(Number((missing * 10).toFixed(6))) / 10, p.saleUnit)) : Math.ceil(Number(missing.toFixed(6)))
}
