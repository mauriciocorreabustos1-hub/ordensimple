// Pronóstico de ventas: promedio de cada día de la semana en las últimas semanas completas. Sin datos suficientes, no se pronostica.

/** Semanas completas que se miran y mínimos para atreverse a dar una cifra. */
export const FORECAST_WEEKS = 8
export const FORECAST_MIN_DAYS = 21
export const FORECAST_MIN_SALE_DAYS = 8

export type DaySales = { /** 0 = domingo … 6 = sábado. */ weekday: number; sales: number }

export type Forecast = {
  /** Lo vendido hasta ahora más lo que falta, según el promedio de cada día de la semana. */
  total: number
  low: number
  high: number
  /** Lo que se espera para los próximos 7 días (desde mañana). */
  next7: number
}

/**
 * @param history días completos anteriores a hoy, del más viejo al más nuevo (desde que el negocio empezó a vender).
 * @param soFar ventas del mes hasta ahora, con las de hoy.
 * @param today ventas de hoy y su día de la semana.
 * @param daysAfterToday cuántos días del mes quedan después de hoy.
 */
export function forecastMonth(history: DaySales[], soFar: number, today: DaySales, daysAfterToday: number): Forecast | null {
  if (history.length < FORECAST_MIN_DAYS || history.filter((d) => d.sales > 0).length < FORECAST_MIN_SALE_DAYS) return null
  const byDay = Array.from({ length: 7 }, (_, w) => {
    const days = history.filter((d) => d.weekday === w).map((d) => d.sales)
    return days.length ? days.reduce((s, n) => s + n, 0) / days.length : 0
  })
  // Cuánto se aleja un día cualquiera de su promedio: con eso se arma el rango.
  const variance = history.reduce((s, d) => s + (d.sales - byDay[d.weekday]) ** 2, 0) / history.length
  const expected = (from: number, count: number) => {
    let sum = 0
    for (let i = 0; i < count; i++) sum += byDay[(from + i) % 7]
    return sum
  }
  const restOfToday = Math.max(0, byDay[today.weekday] - today.sales)
  const total = soFar + restOfToday + expected(today.weekday + 1, daysAfterToday)
  const spread = Math.sqrt(variance * (daysAfterToday + (restOfToday > 0 ? 1 : 0)))
  return {
    total: Math.max(0, Math.round(total)),
    low: Math.max(0, Math.round(Math.max(soFar, total - spread))),
    high: Math.max(0, Math.round(total + spread)),
    next7: Math.max(0, Math.round(expected(today.weekday + 1, 7))),
  }
}

/** Redondea a 2 o 3 cifras, para no dar una precisión que un pronóstico no tiene. */
export function roundForecast(n: number): number {
  if (n < 0) return -roundForecast(-n)
  if (n < 1000) return Math.round(n)
  const step = 10 ** (Math.floor(Math.log10(n)) - 1)
  return Math.round(n / step) * step
}
