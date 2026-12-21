import type { PaymentMethod } from "@/generated/prisma/enums"
import { PAYMENT_LABEL } from "@/lib/constants"

// Pago dividido: la venta tiene un medio principal (paga el resto) y, si se dividió, las partes que se pagaron de otra
// forma. En una venta fiada, las partes son lo que el cliente pagó al llevársela: quedan como abonos de esa venta.

export type SplitPart = { method: PaymentMethod; amount: number }

/** Lo más que se puede dividir: el medio principal y dos partes más. */
export const MAX_PARTS = 2

export const splitSum = (parts: SplitPart[]) => parts.reduce((s, p) => s + p.amount, 0)

/** Por qué no sirve esta división, o null si está bien. */
export function splitError(total: number, main: PaymentMethod, parts: SplitPart[]) {
  if (!parts.length) return null
  if (parts.some((p) => p.amount <= 0)) return "Escribe cuánto se pagó en cada parte, o quita la que no uses."
  if (parts.some((p) => p.method === "FIADO")) return "Para fiar una parte, elige Fiado como medio principal y anota lo que pagó ahora."
  if (parts.length > MAX_PARTS || new Set([main, ...parts.map((p) => p.method)]).size !== parts.length + 1) return "Usa un medio de pago distinto en cada parte."
  if (splitSum(parts) >= total) return "Las partes suman lo mismo o más que el total de la venta."
  return null
}

/** Todas las partes con su monto: primero la del medio principal, que paga el resto. */
export const allParts = (total: number, main: PaymentMethod, parts: SplitPart[]): SplitPart[] => [{ method: main, amount: total - splitSum(parts) }, ...parts]

/** "Efectivo" o "Efectivo + Débito"; con `money`, también cuánto en cada uno. */
export function paymentText(total: number, main: PaymentMethod, parts: SplitPart[] = [], money?: (n: number) => string) {
  if (!parts.length) return PAYMENT_LABEL[main]
  return allParts(total, main, parts)
    .map((p) => (money ? `${PAYMENT_LABEL[p.method]} ${money(p.amount)}` : PAYMENT_LABEL[p.method]))
    .join(" + ")
}

/** Las partes de una venta como vienen de la base: pagos aparte del principal o, si fue fiada, lo que pagó al llevársela. */
export const salePartsOf = (s: { payments: SplitPart[]; downPayments: { paymentMethod: PaymentMethod; amount: number }[] }): SplitPart[] => [
  ...s.payments.map((p) => ({ method: p.method, amount: p.amount })),
  ...s.downPayments.map((p) => ({ method: p.paymentMethod, amount: p.amount })),
]

export type SplitMove = { from: PaymentMethod; to: PaymentMethod; amount: number; count: number }

/** Pasa cada parte de su medio principal al medio con que de verdad se pagó. El total no cambia. */
export function applyMoves(rows: { method: PaymentMethod; total: number; count: number }[], moves: SplitMove[]) {
  const by = new Map(rows.map((r) => [r.method, { ...r }]))
  const row = (method: PaymentMethod) => {
    if (!by.has(method)) by.set(method, { method, total: 0, count: 0 })
    return by.get(method)!
  }
  for (const m of moves) {
    row(m.from).total -= m.amount
    row(m.to).total += m.amount
    row(m.to).count += m.count
  }
  return [...by.values()]
}
