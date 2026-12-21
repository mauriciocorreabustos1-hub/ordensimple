// Editar varios productos a la vez: cálculos de los cambios en grupo. Se usan en la pantalla, antes de guardar.

export type Rounding = "none" | "10" | "50" | "100" | "90" | "990"
export const ROUNDINGS: { value: Rounding; label: string }[] = [
  { value: "none", label: "Sin redondear" },
  { value: "10", label: "A los $10" },
  { value: "50", label: "A los $50" },
  { value: "100", label: "A los $100" },
  { value: "90", label: "Terminado en 90" },
  { value: "990", label: "Terminado en 990" },
]

/** Redondea un precio. Nunca lo deja en 0. */
export function roundPrice(n: number, mode: Rounding) {
  const exact = Math.max(1, Math.round(n))
  if (mode === "none") return exact
  if (mode === "90") return Math.max(90, Math.round((exact + 10) / 100) * 100 - 10)
  if (mode === "990") return Math.max(990, Math.round((exact + 10) / 1000) * 1000 - 10)
  const step = Number(mode)
  return Math.max(step, Math.round(exact / step) * step)
}

/** Sube (o baja, con un porcentaje negativo) un monto. */
export const byPercent = (n: number, percent: number) => Math.round(n * (1 + percent / 100))

/** El precio que deja ese margen sobre el precio de venta. Sin costo no se puede calcular. */
export function priceFromMargin(cost: number, margin: number) {
  return cost > 0 && margin >= 0 && margin < 100 ? Math.round(cost / (1 - margin / 100)) : null
}
