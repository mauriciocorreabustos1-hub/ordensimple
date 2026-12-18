import "server-only"
import { db } from "@/lib/db"
import { startOfMonth } from "@/lib/dates"
import { saasMetrics } from "@/lib/saas-metrics"
import { pushConfigured } from "@/server/push"

// Datos del panel de administración: ingresos, sistema, auditoría, soporte y avisos. Siempre detrás de requireAdmin().

const TZ = "America/Santiago"
const DAY = 86_400_000

/** Ingresos por suscripciones, bajas y conversión, con los cobros reales de Mercado Pago. */
export async function getSaasOverview(now = new Date()) {
  const monthStart = startOfMonth(now, TZ)
  const [subs, owners, thisMonth, lastMonth, payments, recent] = await Promise.all([
    db.subscription.findMany({ select: { businessId: true, status: true, amount: true, fullAmount: true, currency: true, createdAt: true, lastChargedAt: true, cancelledAt: true } }),
    // Conversión por persona: quien tiene tres sucursales cuenta una vez.
    db.user.findMany({
      where: { memberships: { some: { role: "OWNER" } } },
      select: {
        createdAt: true,
        memberships: { where: { role: "OWNER" }, select: { business: { select: { subscriptions: { where: { lastChargedAt: { not: null } }, select: { id: true }, take: 1 } } } } },
      },
    }),
    db.subscriptionPayment.aggregate({ where: { chargedAt: { gte: monthStart }, currency: "CLP" }, _sum: { amount: true }, _count: true }),
    db.subscriptionPayment.aggregate({ where: { chargedAt: { gte: startOfMonth(now, TZ, -1), lt: monthStart }, currency: "CLP" }, _sum: { amount: true } }),
    db.subscriptionPayment.findMany({ orderBy: { chargedAt: "desc" }, take: 15, include: { business: { select: { name: true } } } }),
    db.subscription.findMany({
      // Las que nunca se pagaron y se cancelaron solo estorban.
      where: { OR: [{ lastChargedAt: { not: null } }, { status: { not: "cancelled" } }] },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: { business: { select: { name: true, members: { where: { role: "OWNER" }, select: { userId: true }, take: 1 } } } },
    }),
  ])
  const paidOnce = (o: (typeof owners)[number]) => o.memberships.some((m) => m.business.subscriptions.length > 0)
  const cohort = owners.filter((o) => o.createdAt.getTime() >= now.getTime() - 90 * DAY)
  const converted = owners.filter(paidOnce).length
  return {
    ...saasMetrics(subs, now),
    owners: owners.length,
    converted,
    conversion: owners.length ? converted / owners.length : null,
    cohort: { owners: cohort.length, converted: cohort.filter(paidOnce).length },
    income: { month: thisMonth._sum.amount ?? 0, monthCount: thisMonth._count, previous: lastMonth._sum.amount ?? 0 },
    payments,
    subscriptions: recent,
  }
}

export type SaasOverview = Awaited<ReturnType<typeof getSaasOverview>>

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
    push: pushConfigured(),
    photos: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    webhooks,
    brokenWebhooks,
    campaign,
  }
}

export type SystemHealth = Awaited<ReturnType<typeof getSystemHealth>>

export async function listAudit() {
  return db.adminAudit.findMany({ orderBy: { createdAt: "desc" }, take: 60 })
}

export async function listTickets() {
  const include = {
    business: { select: { name: true } },
    user: { select: { id: true, name: true, email: true } },
    messages: { orderBy: { createdAt: "asc" as const } },
  }
  const [open, rest] = await Promise.all([
    // Las que esperan respuesta van todas, de la más antigua a la más nueva.
    db.supportTicket.findMany({ where: { status: "OPEN" }, orderBy: { lastMessageAt: "asc" }, include }),
    db.supportTicket.findMany({ where: { status: { not: "OPEN" } }, orderBy: { lastMessageAt: "desc" }, take: 30, include }),
  ])
  return { open, rest }
}

export async function listAnnouncements() {
  const rows = await db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 15 })
  const read = await db.notification.groupBy({ by: ["announcementId"], where: { announcementId: { in: rows.map((r) => r.id) }, readAt: { not: null } }, _count: true })
  const byId = new Map(read.map((r) => [r.announcementId, r._count]))
  return rows.map((r) => ({ ...r, read: byId.get(r.id) ?? 0 }))
}
