import { addDays, startOfDay } from "@/lib/dates"

/** Con cuántos días de anticipación se avisa un pago (0 = solo el mismo día). */
export const REMINDER_DAYS = [0, 1, 3, 7] as const
const OVERDUE_REPEAT_MS = 3 * 86_400_000

/**
 * ¿Toca avisar hoy este pago? Una vez al entrar en el plazo elegido, otra el día que vence y, si se atrasa, cada 3 días.
 * `last` es cuándo se avisó por última vez (null = nunca). Si un día la tarea no corrió, avisa al siguiente.
 */
export function remindToday(dueDate: Date, last: Date | null, lead: number, now: Date, timezone: string) {
  const today = startOfDay(now, timezone)
  const due = startOfDay(dueDate, timezone)
  if (due < today) return !last || now.getTime() - last.getTime() >= OVERDUE_REPEAT_MS
  const opens = addDays(due, -lead, timezone)
  if (today < opens) return false
  return !last || last < opens || (due.getTime() === today.getTime() && last < today)
}

/** "venció hace 2 días", "vence hoy", "vence mañana", "vence en 3 días". */
export function dueText(days: number) {
  if (days < 0) return `venció hace ${-days} día${days === -1 ? "" : "s"}`
  return days === 0 ? "vence hoy" : days === 1 ? "vence mañana" : `vence en ${days} días`
}
