import "server-only"
import type { Role } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { can } from "@/lib/roles"

type Viewer = { businessId: string; role: Role; user: { id: string } }

/** Dueño y administradores ven las consultas del negocio; cada empleado, solo las suyas. Siempre del negocio activo. */
export function ticketScope(ctx: Viewer) {
  return { businessId: ctx.businessId, ...(can(ctx.role, "settings:manage") ? {} : { userId: ctx.user.id }) }
}

export function myTickets(ctx: Viewer) {
  return db.supportTicket.findMany({
    where: ticketScope(ctx),
    orderBy: { lastMessageAt: "desc" },
    take: 30,
    include: { messages: { orderBy: { createdAt: "asc" } } },
  })
}

/** Avisos sin leer de una persona en el negocio que tiene abierto (los del equipo los ve en cualquiera). */
export function unreadNotices(userId: string, businessId: string) {
  return db.notification.findMany({
    where: { userId, readAt: null, type: { not: "ALERT" }, OR: [{ businessId }, { announcementId: { not: null } }] },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { id: true, title: true, body: true, url: true },
  })
}
