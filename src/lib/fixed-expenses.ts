import { zonedParts, zonedTimeToUtc } from "@/lib/dates"

// Gastos fijos: arriendo, internet, sueldos… Se repiten cada mes, el mismo día. Solo cálculos de fechas, sin base de datos.

export type FixedSchedule = { day: number; /** Último mes ya anotado o saltado ("2026-12"). */ lastMonth: string }

const monthKey = (year: number, month: number) => {
  const d = new Date(Date.UTC(year, month - 1, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

/** "2026-12" + 1 → "2027-01". */
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number)
  return monthKey(y, m + by)
}

/** El día que toca en un mes ("AAAA-MM-DD"). El 31 pasa al último día en los meses más cortos. */
export function dueKey(month: string, day: number) {
  const [y, m] = month.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`
}

/** El próximo mes que falta anotar y el día en que toca (al mediodía, en la zona del negocio). */
export function nextDue(s: FixedSchedule, timezone: string) {
  const month = shiftMonth(s.lastMonth, 1)
  const key = dueKey(month, s.day)
  const [y, m, d] = key.split("-").map(Number)
  return { month, key, date: zonedTimeToUtc(y, m, d, timezone, 12) }
}

/** Con qué mes parte un gasto fijo nuevo: incluye el mes actual o empieza el próximo. */
export function firstLastMonth(includeThisMonth: boolean, now: Date, timezone: string) {
  const p = zonedParts(now, timezone)
  return monthKey(p.year, p.month - (includeThisMonth ? 1 : 0))
}

/** Los que tocan entre hoy (con los atrasados) y `until`. Un gasto mensual puede tocar dos veces en 31 días. */
export function dueBefore<T extends FixedSchedule>(rows: T[], until: Date, timezone: string) {
  const out: (T & { dueDate: Date; month: string })[] = []
  for (const r of rows) {
    let lastMonth = r.lastMonth
    for (let i = 0; i < 12; i++) {
      const due = nextDue({ day: r.day, lastMonth }, timezone)
      if (due.date >= until) break
      out.push({ ...r, dueDate: due.date, month: due.month })
      lastMonth = due.month
    }
  }
  return out.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
}
