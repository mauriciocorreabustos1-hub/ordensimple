import "server-only"
import { db } from "@/lib/db"
import { addDays, startOfDay, startOfMonth } from "@/lib/dates"
import { totalsBetween } from "@/server/queries/aggregates"

/**
 * Las sucursales (negocios) donde la persona ve los números, con lo que llevan del mes y lo de las mismas fechas del mes
 * pasado, para compararlas. Solo cuando son dos o más.
 */
export async function getBranchComparison(userId: string, now = new Date()) {
  const memberships = await db.businessMember.findMany({
    where: { userId, role: { in: ["OWNER", "ADMIN"] }, business: { onboardingCompleted: true } },
    orderBy: { createdAt: "asc" },
    select: { business: { select: { id: true, name: true, currency: true, timezone: true } } },
  })
  if (memberships.length < 2) return null
  return Promise.all(
    memberships.map(async ({ business: b }) => {
      const tomorrow = addDays(startOfDay(now, b.timezone), 1, b.timezone)
      const monthStart = startOfMonth(now, b.timezone)
      const prevStart = startOfMonth(now, b.timezone, -1)
      const samePoint = new Date(Math.min(prevStart.getTime() + (now.getTime() - monthStart.getTime()), monthStart.getTime()))
      const [month, previous] = await Promise.all([totalsBetween(b.id, monthStart, tomorrow), totalsBetween(b.id, prevStart, samePoint)])
      return { ...b, month, previous }
    }),
  )
}

export type BranchRow = NonNullable<Awaited<ReturnType<typeof getBranchComparison>>>[number]
