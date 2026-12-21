/** Cuántos se pueden vender: el stock propio o, en un combo, lo que alcance con lo que trae. Null: sin control de stock. */
export function availableStock(p: { trackStock: boolean; stock: number; comboItems: { quantity: number; product: { trackStock: boolean; stock: number } }[] }): number | null {
  if (!p.comboItems.length) return p.trackStock ? Math.max(0, p.stock) : null
  const limits = p.comboItems.filter((c) => c.product.trackStock).map((c) => Math.floor(Math.max(0, c.product.stock) / c.quantity + 1e-9))
  return limits.length ? Math.min(...limits) : null
}

/** Lo que hay que leer de cada producto para usar `availableStock`. */
export const COMBO_STOCK = { select: { quantity: true, product: { select: { trackStock: true, stock: true } } } } as const
