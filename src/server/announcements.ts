import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import type { AnnouncementActivity, AnnouncementPlan } from "@/lib/support"
import { rubroWhere } from "@/server/queries/campaigns"

export type Segment = { plan: AnnouncementPlan; activity: AnnouncementActivity; rubros: string[] }

/** Negocios del grupo elegido, por plan, rubro y si están anotando ventas (últimos 14 días). */
async function segmentWhere({ plan, activity, rubros }: Segment, now = new Date()): Promise<Prisma.BusinessWhereInput> {
  const paid: Prisma.BusinessWhereInput = { plan: { not: "FREE" }, OR: [{ planExpiresAt: null }, { planExpiresAt: { gt: now } }] }
  const recent = { date: { gte: new Date(now.getTime() - 14 * 86_400_000) } }
  const byActivity: Record<AnnouncementActivity, Prisma.BusinessWhereInput> = {
    ALL: {},
    SELLING: { sales: { some: recent } },
    STOPPED: { AND: [{ sales: { some: {} } }, { sales: { none: recent } }] },
    NEVER: { sales: { none: {} } },
  }
  return {
    onboardingCompleted: true,
    AND: [plan === "PAID" ? paid : plan === "FREE" ? { NOT: paid } : {}, byActivity[activity], ...(rubros.length ? [await rubroWhere(rubros)] : [])],
  }
}

/** Dueños y administradores de esos negocios: una vez cada persona, aunque tenga varias sucursales. */
export async function segmentPeople(segment: Segment) {
  const members = await db.businessMember.findMany({
    where: { role: { in: ["OWNER", "ADMIN"] }, business: await segmentWhere(segment) },
    select: { userId: true, businessId: true },
    orderBy: { createdAt: "desc" },
  })
  return [...new Map(members.map((m) => [m.userId, m])).values()]
}
