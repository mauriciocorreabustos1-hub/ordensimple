import "server-only"
import { db } from "@/lib/db"
import type { AdminRange } from "@/lib/admin-range"
import { pushConfigured } from "@/server/push"

// Datos del panel de administración: sistema, auditoría, soporte y avisos. Siempre detrás de requireAdmin().

/** Salud de la plataforma: base de datos, tarea diaria e integraciones. */
export async function getSystemHealth(now = new Date()) {
  const started = performance.now()
  await db.$queryRaw`SELECT 1`
  const dbMs = Math.round(performance.now() - started)
  const [runs, webhooks, brokenWebhooks, campaign] = await Promise.all([
    db.cronRun.findMany({ orderBy: { createdAt: "desc" }, take: 7 }),
    db.webhook.count({ where: { active: true } }),
    db.webhook.count({ where: { failCount: { gt: 0 } } }),
    db.emailCampaign.findFirst({ where: { sentAt: { not: null } }, orderBy: { sentAt: "desc" }, select: { sentAt: true, sentCount: true, failedCount: true } }),
  ])
  const last = runs[0] ?? null
  return {
    dbMs,
    runs,
    /** Corre una vez al día: con más de 26 horas, algo pasó. */
    cronLate: Boolean(last && now.getTime() - last.createdAt.getTime() > 26 * 3_600_000),
    email: Boolean(process.env.RESEND_API_KEY),
    emailEvents: Boolean(process.env.RESEND_WEBHOOK_SECRET),
    push: pushConfigured(),
    photos: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    webhooks,
    brokenWebhooks,
    campaign,
  }
}

export type SystemHealth = Awaited<ReturnType<typeof getSystemHealth>>

export const AUDIT_PAGE_SIZE = 40

/** Cambios del equipo, por fecha y persona. */
export async function listAudit({ range, actor, page }: { range: Pick<AdminRange, "from" | "to">; actor?: string; page: number }) {
  const dates = { createdAt: { gte: range.from, lt: range.to } }
  const where = { ...dates, ...(actor ? { actor } : {}) }
  const [rows, total, actors] = await Promise.all([
    db.adminAudit.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE }),
    db.adminAudit.count({ where }),
    db.adminAudit.groupBy({ by: ["actor"], where: dates, _count: true, orderBy: { actor: "asc" } }),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)), actors: actors.map((a) => ({ actor: a.actor, count: a._count })) }
}

const TICKETS_PAGE_SIZE = 20

export async function listTickets(page = 1) {
  const include = {
    business: { select: { name: true } },
    user: { select: { id: true, name: true, email: true } },
    messages: { orderBy: { createdAt: "asc" as const } },
  }
  const closed = { status: { not: "OPEN" as const } }
  const [open, rest, total] = await Promise.all([
    // Las que esperan respuesta van todas, de la más antigua a la más nueva.
    db.supportTicket.findMany({ where: { status: "OPEN" }, orderBy: { lastMessageAt: "asc" }, include }),
    db.supportTicket.findMany({ where: closed, orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }], skip: (page - 1) * TICKETS_PAGE_SIZE, take: TICKETS_PAGE_SIZE, include }),
    db.supportTicket.count({ where: closed }),
  ])
  return { open, rest, total, pages: Math.max(1, Math.ceil(total / TICKETS_PAGE_SIZE)) }
}

export async function listAnnouncements() {
  const rows = await db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 15 })
  const read = await db.notification.groupBy({ by: ["announcementId"], where: { announcementId: { in: rows.map((r) => r.id) }, readAt: { not: null } }, _count: true })
  const byId = new Map(read.map((r) => [r.announcementId, r._count]))
  return rows.map((r) => ({ ...r, read: byId.get(r.id) ?? 0 }))
}
