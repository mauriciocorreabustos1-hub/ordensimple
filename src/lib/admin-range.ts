import { addDays, dateKeyToUtc, formatDate, startOfDay, toDateKey } from "@/lib/dates"

export const ADMIN_TZ = "America/Santiago"
const KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const MAX_DAYS = 800

export type AdminRange = { desde: string; hasta: string; from: Date; /** Primer instante fuera del período. */ to: Date; days: number; /** Los mismos días justo antes. Si el período incluye hoy, llega hasta esta misma hora: un día a medias no se compara con uno entero. */ previous: { from: Date; to: Date }; label: string }

/** Período elegido en el panel (?desde=&hasta=). Si falta o no es válido: los últimos `fallbackDays` días. */
export function adminRange(params: Record<string, string | string[] | undefined>, fallbackDays = 30, now = new Date()): AdminRange {
  const today = toDateKey(now, ADMIN_TZ)
  const read = (v: unknown) => (typeof v === "string" && KEY.test(v) ? v : null)
  let hasta = read(params.hasta) ?? today
  if (hasta > today) hasta = today
  let desde = read(params.desde) ?? toDateKey(addDays(dateKeyToUtc(hasta, ADMIN_TZ), 1 - fallbackDays, ADMIN_TZ), ADMIN_TZ)
  if (desde > hasta) [desde, hasta] = [hasta, desde]
  const to = addDays(dateKeyToUtc(hasta, ADMIN_TZ), 1, ADMIN_TZ)
  const oldest = addDays(to, -MAX_DAYS, ADMIN_TZ)
  let from = dateKeyToUtc(desde, ADMIN_TZ)
  if (from < oldest) {
    from = oldest
    desde = toDateKey(from, ADMIN_TZ)
  }
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000)
  const before = addDays(from, -days, ADMIN_TZ)
  const previousTo = to > now ? new Date(Math.min(from.getTime(), before.getTime() + (now.getTime() - from.getTime()))) : from
  const short = (d: Date) => formatDate(d, ADMIN_TZ, { day: "numeric", month: "short", year: "numeric" })
  return { desde, hasta, from, to, days, previous: { from: before, to: previousTo }, label: desde === hasta ? `el ${short(from)}` : `del ${short(from)} al ${short(startOfDay(new Date(to.getTime() - 1), ADMIN_TZ))}` }
}
