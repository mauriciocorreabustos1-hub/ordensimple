import "server-only"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import type { AdminRange } from "@/lib/admin-range"

export const CAMPAIGNS_PAGE_SIZE = 15
/** Días después del correo en que se mira si la persona hizo lo que se le pedía. */
export const CONVERSION_DAYS = 14

const GOALS: Record<string, string> = {
  RECORDAR_CONFIGURAR: "configuraron su negocio",
  RECORDAR_PRIMERA: "anotaron ventas",
  RECORDAR_VOLVER: "anotaron ventas",
}
export const campaignGoal = (audience: string) => GOALS[audience] ?? "pagaron un plan"

/** Campañas del período con sus resultados por persona. Las anteriores al seguimiento solo tienen los totales de envío. */
export async function listCampaignStats(range: Pick<AdminRange, "from" | "to">, page: number) {
  const where: Prisma.EmailCampaignWhereInput = { createdAt: { gte: range.from, lt: range.to } }
  const [total, rows] = await Promise.all([
    db.emailCampaign.count({ where }),
    db.emailCampaign.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * CAMPAIGNS_PAGE_SIZE, take: CAMPAIGNS_PAGE_SIZE }),
  ])
  const ids = rows.map((r) => r.id)
  const window = Prisma.sql`e."createdAt" AND e."createdAt" + make_interval(days => ${CONVERSION_DAYS}::int)`
  const stats = ids.length
    ? await db.$queryRaw<{ id: string; tracked: bigint; delivered: bigint; bounced: bigint; complained: bigint; clicked: bigint; withButton: bigint; converted: bigint }[]>`
        SELECT c."id", COUNT(*) AS tracked, COUNT(e."deliveredAt") AS delivered, COUNT(e."bouncedAt") AS bounced, COUNT(e."complainedAt") AS complained,
          COUNT(e."clickedAt") AS clicked, COUNT(e."url") AS "withButton",
          COUNT(*) FILTER (WHERE e."userId" IS NOT NULL AND CASE
            WHEN c."audience" = 'RECORDAR_CONFIGURAR' THEN EXISTS (
              SELECT 1 FROM "business_member" m JOIN "business" b ON b."id" = m."businessId"
              WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND b."onboardingCompleted" AND m."createdAt" BETWEEN ${window})
            WHEN c."audience" IN ('RECORDAR_PRIMERA', 'RECORDAR_VOLVER') THEN EXISTS (
              SELECT 1 FROM "business_member" m JOIN "sale" s ON s."businessId" = m."businessId"
              WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND s."createdAt" BETWEEN ${window})
            -- Un pago nuevo: renovar un plan que ya se pagaba cada mes no es mérito del correo.
            ELSE EXISTS (
              SELECT 1 FROM "business_member" m JOIN "subscription_payment" p ON p."businessId" = m."businessId"
              WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND p."chargedAt" BETWEEN ${window}
                AND NOT EXISTS (SELECT 1 FROM "subscription_payment" old WHERE old."businessId" = m."businessId"
                  AND old."chargedAt" < e."createdAt" AND old."chargedAt" > e."createdAt" - INTERVAL '40 days'))
          END) AS converted
        FROM "email_send" e JOIN "email_campaign" c ON c."id" = e."campaignId"
        WHERE e."campaignId" IN (${Prisma.join(ids)}) AND NOT e."failed"
        GROUP BY c."id"`
    : []
  const byId = new Map(stats.map((s) => [s.id, s]))
  return {
    total,
    pages: Math.max(1, Math.ceil(total / CAMPAIGNS_PAGE_SIZE)),
    rows: rows.map((r) => {
      const s = byId.get(r.id)
      return {
        ...r,
        stats: s
          ? { tracked: Number(s.tracked), delivered: Number(s.delivered), bounced: Number(s.bounced), complained: Number(s.complained), clicked: Number(s.clicked), withButton: Number(s.withButton), converted: Number(s.converted) }
          : null,
      }
    }),
  }
}

export type CampaignRow = Awaited<ReturnType<typeof listCampaignStats>>["rows"][number]
