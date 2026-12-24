import "server-only"
import { db } from "@/lib/db"
import type { ActivityArea } from "@/lib/activity-areas"
import type { BusinessContext } from "@/server/session"

/** Cuánto se guardan el historial y los avisos ya vistos. */
const KEEP_ACTIVITY_DAYS = 365
const KEEP_ALERTS_DAYS = 90

/**
 * Anota en el historial del negocio quién cambió o borró algo (lo ven el dueño y los administradores).
 * Se llama cuando el cambio ya está hecho: si esto falla, no se le dice a la persona que falló su cambio.
 */
export async function logActivity(ctx: Pick<BusinessContext, "businessId" | "user">, area: ActivityArea, summary: string, businessIds: string[] = [ctx.businessId]) {
  try {
    await db.activityLog.createMany({
      data: businessIds.map((businessId) => ({ businessId, userId: ctx.user.id, userName: ctx.user.name.slice(0, 80), area, summary: summary.slice(0, 300) })),
    })
  } catch (error) {
    console.error("[historial] no se pudo anotar", area, error)
  }
}

const PAGE = 50

export async function listActivity(businessId: string, area: ActivityArea | null, page: number) {
  const rows = await db.activityLog.findMany({
    where: { businessId, ...(area ? { area } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE,
    take: PAGE + 1,
    select: { id: true, userName: true, area: true, summary: true, createdAt: true },
  })
  return { rows: rows.slice(0, PAGE), more: rows.length > PAGE }
}

/** Limpieza diaria: el historial de más de un año y los avisos automáticos de más de 90 días. */
export async function cleanOldActivity(now = new Date()) {
  const before = (days: number) => new Date(now.getTime() - days * 86_400_000)
  const [activity, alerts] = await Promise.all([
    db.activityLog.deleteMany({ where: { createdAt: { lt: before(KEEP_ACTIVITY_DAYS) } } }),
    db.notification.deleteMany({ where: { type: "ALERT", createdAt: { lt: before(KEEP_ALERTS_DAYS) } } }),
  ])
  return { historial: activity.count, avisos: alerts.count }
}
