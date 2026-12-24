import "server-only"
import { cache } from "react"
import { db } from "@/lib/db"

const LIMIT = 50

/** Avisos automáticos sin ver de esta persona en este negocio (para el número de la campana). */
export const unseenAlerts = cache((userId: string, businessId: string) => db.notification.count({ where: { userId, businessId, type: "ALERT", readAt: null, doneAt: null } }))

/** Los últimos avisos. Al abrir la pantalla quedan vistos, pero en esta visita se marcan los nuevos. */
export async function openAlerts(userId: string, businessId: string, now = new Date()) {
  const where = { userId, businessId, type: "ALERT" as const, doneAt: null }
  const rows = await db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: LIMIT, select: { id: true, title: true, body: true, url: true, readAt: true, createdAt: true } })
  if (rows.some((r) => !r.readAt)) await db.notification.updateMany({ where: { ...where, readAt: null, createdAt: { lte: rows[0].createdAt } }, data: { readAt: now } })
  return rows
}
