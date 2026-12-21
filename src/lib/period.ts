import { addDays, startOfDay, startOfMonth } from "@/lib/dates"

const DAY = 86_400_000

/**
 * El período con que se compara un rango [from, to): si parte el día 1, los mismos días del mes anterior (o el mes
 * anterior completo, si el rango es un mes completo); si no, los días justo antes. Si el rango llega hasta hoy, se
 * compara hasta esta misma hora, para no enfrentar medio día con un día entero.
 */
export function previousPeriod(from: Date, to: Date, timezone: string, now = new Date()) {
  const lengthDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY))
  const monthStart = startOfMonth(from, timezone)
  const oneMonth = monthStart.getTime() === from.getTime() && to <= startOfMonth(from, timezone, 1)
  const prevFrom = oneMonth ? startOfMonth(from, timezone, -1) : addDays(from, -lengthDays, timezone)
  const whole = oneMonth && to.getTime() === startOfMonth(from, timezone, 1).getTime()
  let prevTo = whole ? from : addDays(prevFrom, lengthDays, timezone)
  if (now >= from && now < to) {
    const passed = Math.round((startOfDay(now, timezone).getTime() - from.getTime()) / DAY)
    prevTo = new Date(addDays(prevFrom, passed, timezone).getTime() + (now.getTime() - startOfDay(now, timezone).getTime()))
  }
  return { from: prevFrom, to: prevTo > from ? from : prevTo }
}
