import "server-only"
import type { Tx } from "@/server/sale-core"

export type PriceSource = "Edición" | "Compra" | "Importación" | "Receta" | "Transformación" | "Combo" | "Edición de varios"
type Before = { id: string; cost: number; price: number }

/**
 * Deja anotado un cambio de costo o de precio (si de verdad cambió) y pone al día el costo de los combos que llevan
 * ese producto. Se llama después de guardar el producto, dentro de la misma transacción.
 */
export async function recordPriceChange(tx: Tx, businessId: string, before: Before, after: { cost: number; price: number }, source: PriceSource, opts: { detail?: string; userId?: string } = {}) {
  if (before.cost === after.cost && before.price === after.price) return
  await tx.priceChange.create({
    data: {
      businessId,
      productId: before.id,
      costBefore: before.cost,
      costAfter: after.cost,
      priceBefore: before.price,
      priceAfter: after.price,
      source,
      detail: opts.detail?.slice(0, 120),
      createdById: opts.userId,
    },
  })
  if (before.cost !== after.cost) await refreshCombos(tx, businessId, [before.id], opts.userId)
}

/** Vuelve a sumar el costo de los combos que llevan alguno de estos productos. */
export async function refreshCombos(tx: Tx, businessId: string, productIds: string[], userId?: string) {
  if (!productIds.length) return
  const combos = await tx.product.findMany({
    where: { businessId, comboItems: { some: { productId: { in: productIds } } } },
    select: { id: true, cost: true, price: true, comboItems: { select: { quantity: true, product: { select: { cost: true } } } } },
  })
  for (const c of combos) {
    const cost = comboCost(c.comboItems)
    if (cost === c.cost) continue
    await tx.product.update({ where: { id: c.id }, data: { cost } })
    await recordPriceChange(tx, businessId, c, { cost, price: c.price }, "Combo", { userId })
  }
}

export const comboCost = (items: { quantity: number; product: { cost: number } }[]) => Math.round(items.reduce((s, i) => s + i.quantity * i.product.cost, 0))
