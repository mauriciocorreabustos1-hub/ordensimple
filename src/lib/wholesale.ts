// Precio por mayor: se cobra solo desde cierta cantidad, o siempre a los clientes marcados como mayoristas.

export type WholesalePrices = { price: number; wholesalePrice?: number | null; wholesaleMin?: number | null }

/** Si a esta cantidad (o a este cliente) le corresponde el precio por mayor. */
export function isWholesale(p: WholesalePrices, quantity: number, wholesaleCustomer = false) {
  if (!p.wholesalePrice || p.wholesalePrice >= p.price) return false
  return wholesaleCustomer || Boolean(p.wholesaleMin && quantity >= p.wholesaleMin)
}

export const unitPriceFor = (p: WholesalePrices, quantity: number, wholesaleCustomer = false) => (isWholesale(p, quantity, wholesaleCustomer) ? p.wholesalePrice! : p.price)
