// Salud de un cliente, de 0 a 100, con lo que de verdad hace en la app. Sirve para saber a quién escribirle primero.

export type HealthInput = {
  /** Días desde que creó su cuenta. */
  ageDays: number
  /** Días desde la última venta anotada. null: nunca vendió. */
  daysSinceSale: number | null
  /** Días desde la última vez que alguien del negocio entró. null: sin dato. */
  daysSinceSeen: number | null
  /** Días distintos con ventas en los últimos 30. */
  activeDays30: number
  sales30: number
  /** Ventas de los 30 días anteriores a esos. */
  salesPrev30: number
  /** Cuántas cosas usa además de vender: productos, gastos, clientes, equipo y funciones de la app (0 a 5). */
  breadth: number
}

export const HEALTH_LEVELS = {
  SANA: { label: "Sana", hint: "70 puntos o más" },
  ATENCION: { label: "En observación", hint: "Entre 40 y 69 puntos" },
  RIESGO: { label: "En riesgo", hint: "Menos de 40 puntos" },
  NUEVA: { label: "Nueva", hint: "Menos de 14 días y aún sin ventas" },
  SIN_PARTIR: { label: "Sin partir", hint: "14 días o más sin anotar su primera venta" },
} as const
export type HealthLevel = keyof typeof HEALTH_LEVELS
export const HEALTH_LEVEL_KEYS = Object.keys(HEALTH_LEVELS) as HealthLevel[]

/** Puntos máximos de cada parte (suman 100). */
export const HEALTH_PARTS = { venta: 30, frecuencia: 30, tendencia: 15, entrada: 15, variedad: 10 } as const

const step = (days: number | null, steps: [number, number][]) => (days === null ? 0 : (steps.find(([max]) => days <= max)?.[1] ?? 0))

export function healthScore(h: HealthInput) {
  const ratio = h.salesPrev30 > 0 ? h.sales30 / h.salesPrev30 : h.sales30 > 0 ? 1 : 0
  const parts = {
    venta: step(h.daysSinceSale, [[2, 30], [7, 24], [14, 12], [30, 5]]),
    // Vender la mitad de los días del mes ya es uso completo: muchos negocios no abren todos los días.
    frecuencia: Math.round((Math.min(h.activeDays30, 15) / 15) * HEALTH_PARTS.frecuencia),
    tendencia: ratio >= 0.9 ? 15 : ratio >= 0.6 ? 9 : ratio > 0 ? 4 : 0,
    entrada: step(h.daysSinceSeen, [[2, 15], [7, 11], [14, 6]]),
    variedad: Math.min(5, Math.max(0, h.breadth)) * 2,
  }
  const score = Object.values(parts).reduce((n, p) => n + p, 0)
  const level: HealthLevel = h.daysSinceSale === null ? (h.ageDays < 14 ? "NUEVA" : "SIN_PARTIR") : score >= 70 ? "SANA" : score >= 40 ? "ATENCION" : "RIESGO"
  return { score, level, parts, reason: reason(h, ratio) }
}

/** Lo primero que explica el puntaje, en una frase. */
function reason(h: HealthInput, ratio: number) {
  if (h.daysSinceSale === null) return "Nunca ha anotado una venta"
  if (h.daysSinceSale > 7) return `${Math.floor(h.daysSinceSale)} días sin anotar ventas`
  if (h.salesPrev30 >= 5 && ratio < 0.6) return `Anota ${Math.round((1 - ratio) * 100)}% menos ventas que el mes anterior`
  if (h.activeDays30 < 5) return `Vendió solo ${h.activeDays30} ${h.activeDays30 === 1 ? "día" : "días"} en el último mes`
  if (h.breadth < 2) return "Usa la app solo para anotar ventas"
  return `Vendió ${h.activeDays30} días en el último mes`
}
