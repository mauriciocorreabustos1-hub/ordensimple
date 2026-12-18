import "server-only"
import { db } from "@/lib/db"
import { REMINDER_TEMPLATES } from "@/lib/reminder-templates"
import { sendReminderCampaign } from "@/server/reminders"
import { getReminderSegments, REMINDER_SEGMENT_KEYS, REMINDER_SEGMENTS, type ReminderSegment } from "@/server/queries/sales-reminders"

const DAY = 86_400_000
/** Ventana en que se cuenta el máximo de recordatorios por persona. */
export const REACTIVATION_WINDOW_DAYS = 90
export const AUTOMATIC = "Automático"

const DEFAULTS = { enabled: false, segments: [...REMINDER_SEGMENT_KEYS] as string[], gapDays: 14, maxPerPerson: 3, dailyLimit: 30, updatedBy: null as string | null }

export async function getReactivationSettings() {
  const row = await db.reactivationSettings.findUnique({ where: { id: "default" } })
  return row ?? { ...DEFAULTS, updatedAt: null }
}

export type ReactivationRules = { segments: string[]; gapDays: number; maxPerPerson: number; dailyLimit: number }

/**
 * A quién se le escribiría hoy, con las reglas puestas: aceptó recibir correos, no pidió la baja, su correo no rebotó, no
 * recibió otra campaña hace poco y no pasó su máximo de recordatorios.
 */
export async function planReactivation(rules: ReactivationRules, now = new Date()) {
  const since = new Date(now.getTime() - REACTIVATION_WINDOW_DAYS * DAY)
  const gap = now.getTime() - rules.gapDays * DAY
  const [groups, history] = await Promise.all([
    getReminderSegments(now),
    db.emailCampaign.findMany({ where: { createdAt: { gte: since } }, select: { audience: true, createdAt: true, toEmails: true, createdBy: true, sends: { select: { userId: true } } } }),
  ])
  const ids = REMINDER_SEGMENT_KEYS.flatMap((k) => groups[k].people.map((p) => p.id))
  const people = ids.length
    ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, marketingOptIn: true, _count: { select: { emailSends: { where: { OR: [{ bouncedAt: { not: null } }, { complainedAt: { not: null } }] } } } } } })
    : []
  const consent = new Set(people.filter((p) => p.marketingOptIn).map((p) => p.id))
  const broken = new Set(people.filter((p) => p._count.emailSends > 0).map((p) => p.id))

  const reminders = new Set<string>(Object.values(REMINDER_SEGMENTS).map((s) => s.audience))
  const recent = new Set<string>()
  const received = new Map<string, number>()
  let today = 0
  for (const c of history) {
    const who = new Set([...c.sends.map((s) => s.userId ?? ""), ...(c.toEmails ?? "").split(",").map((e) => e.trim().toLowerCase())].filter(Boolean))
    if (c.createdAt.getTime() > gap) for (const w of who) recent.add(w)
    if (reminders.has(c.audience)) for (const w of who) received.set(w, (received.get(w) ?? 0) + 1)
    if (c.createdBy === AUTOMATIC && now.getTime() - c.createdAt.getTime() < 20 * 3_600_000) today += c.sends.length
  }

  const skipped = { consent: 0, broken: 0, recent: 0, limit: 0 }
  let left = Math.max(0, rules.dailyLimit - today)
  const batches: { segment: ReminderSegment; people: (typeof groups)[ReminderSegment]["people"]; waiting: number }[] = []
  for (const segment of REMINDER_SEGMENT_KEYS.filter((k) => rules.segments.includes(k))) {
    const ok = groups[segment].people.filter((p) => {
      const keys = [p.id, p.email.toLowerCase()]
      if (!consent.has(p.id)) return void skipped.consent++
      if (broken.has(p.id)) return void skipped.broken++
      if (keys.some((k) => recent.has(k))) return void skipped.recent++
      if (Math.max(...keys.map((k) => received.get(k) ?? 0)) >= rules.maxPerPerson) return void skipped.limit++
      return true
    })
    const now_ = ok.slice(0, left)
    left -= now_.length
    batches.push({ segment, people: now_, waiting: ok.length - now_.length })
  }
  return { batches, skipped }
}

/** Tarea diaria: envía los recordatorios automáticos si están encendidos. */
export async function runReactivation(now = new Date()) {
  const settings = await getReactivationSettings()
  if (!settings.enabled) return { apagado: true }
  const { batches } = await planReactivation(settings, now)
  let sent = 0
  let failed = 0
  for (const { segment, people } of batches) {
    if (!people.length) continue
    const t = REMINDER_TEMPLATES[segment]
    const r = await sendReminderCampaign({ segment, subject: t.subject, body: t.body, buttonLabel: t.button }, people, AUTOMATIC)
    sent += r.sent
    failed += r.failed
  }
  return { sent, failed }
}
