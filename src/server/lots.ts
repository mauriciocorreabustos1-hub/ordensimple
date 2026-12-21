import "server-only"
import { undatedQuantity } from "@/lib/lots"
import { zonedTimeToUtc } from "@/lib/dates"
import type { Tx } from "@/server/sale-core"

/** El vencimiento se guarda al mediodía del día elegido, en la zona del negocio (igual que en los productos). */
export function lotDate(key: string, timezone: string) {
  const [y, m, d] = key.split("-").map(Number)
  return zonedTimeToUtc(y, m, d, timezone, 12)
}

/**
 * Le pone fecha a una parte del stock. Se llama después de subir el stock, dentro de la misma transacción.
 * Si el producto tenía una sola fecha para todo (sin lotes), esa fecha queda en un lote propio con lo que ya había.
 */
export async function addLot(tx: Tx, businessId: string, productId: string, lot: { quantity: number; expiresAt: Date; code?: string }) {
  const product = await tx.product.findFirstOrThrow({
    where: { id: productId, businessId },
    select: { stock: true, expiresAt: true, lots: { where: { remaining: { gt: 0 } }, select: { remaining: true } } },
  })
  const free = undatedQuantity(product.stock, product.lots)
  // Si el stock venía en negativo, solo queda con fecha lo que de verdad hay.
  const remaining = Math.min(lot.quantity, free)
  const before = undatedQuantity(free, [{ remaining }])
  if (product.expiresAt && !product.lots.length && before > 0) {
    await tx.productLot.create({ data: { businessId, productId, expiresAt: product.expiresAt, quantity: before, remaining: before } })
  }
  await tx.productLot.create({ data: { businessId, productId, expiresAt: lot.expiresAt, code: lot.code || null, quantity: lot.quantity, remaining } })
}
