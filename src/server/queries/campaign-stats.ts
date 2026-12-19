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

const window = Prisma.sql`e."createdAt" AND e."createdAt" + make_interval(days => ${CONVERSION_DAYS}::int)`
/** Un pago nuevo: renovar un plan que ya se pagaba cada mes no es mérito del correo. */
const paid = Prisma.sql`EXISTS (
  SELECT 1 FROM "business_member" m JOIN "subscription_payment" p ON p."businessId" = m."businessId"
  WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND p."chargedAt" BETWEEN ${window}
    AND NOT EXISTS (SELECT 1 FROM "subscription_payment" old WHERE old."businessId" = m."businessId"
      AND old."chargedAt" < e."createdAt" AND old."chargedAt" > e."createdAt" - INTERVAL '40 days'))`
/** ¿La persona hizo lo que el correo le pedía? */
const converted = Prisma.sql`CASE
  WHEN c."audience" = 'RECORDAR_CONFIGURAR' THEN EXISTS (
    SELECT 1 FROM "business_member" m JOIN "business" b ON b."id" = m."businessId"
    WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND b."onboardingCompleted" AND m."createdAt" BETWEEN ${window})
  WHEN c."audience" IN ('RECORDAR_PRIMERA', 'RECORDAR_VOLVER') THEN EXISTS (
    SELECT 1 FROM "business_member" m JOIN "sale" s ON s."businessId" = m."businessId"
    WHERE m."userId" = e."userId" AND m."role" = 'OWNER' AND s."returnOfId" IS NULL AND s."createdAt" BETWEEN ${window})
  ELSE ${paid} END`

/** Campañas del período con sus resultados por persona. Las anteriores al seguimiento solo tienen los totales de envío. */
export async function listCampaignStats(range: Pick<AdminRange, "from" | "to">, page: number) {
  const where: Prisma.EmailCampaignWhereInput = { createdAt: { gte: range.from, lt: range.to } }
  const [total, rows] = await Promise.all([
    db.emailCampaign.count({ where }),
    db.emailCampaign.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * CAMPAIGNS_PAGE_SIZE, take: CAMPAIGNS_PAGE_SIZE }),
  ])
  const ids = rows.map((r) => r.id)
  const stats = ids.length
    ? await db.$queryRaw<{ id: string; tracked: bigint; delivered: bigint; bounced: bigint; complained: bigint; clicked: bigint; withButton: bigint; converted: bigint }[]>`
        SELECT c."id", COUNT(*) AS tracked, COUNT(e."deliveredAt") AS delivered, COUNT(e."bouncedAt") AS bounced, COUNT(e."complainedAt") AS complained,
          COUNT(e."clickedAt") AS clicked, COUNT(e."url") AS "withButton",
          COUNT(*) FILTER (WHERE e."userId" IS NOT NULL AND ${converted}) AS converted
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

export type ReactivationResult = { audience: string; people: number; emails: number; automatic: number; delivered: number; bounced: number; clicked: number; converted: number; paid: number; /** Escritas hace menos de 14 días y que aún no responden: todavía pueden hacerlo. */ waiting: number }

/**
 * Qué lograron los recordatorios enviados en el período, por grupo. Cuenta personas: a quien se le escribió dos veces se
 * cuenta una.
 */
export async function getReactivationResults(range: Pick<AdminRange, "from" | "to">, now = new Date()): Promise<ReactivationResult[]> {
  const rows = await db.$queryRaw<(Record<Exclude<keyof ReactivationResult, "audience">, bigint> & { audience: string })[]>`
    WITH per AS (
      SELECT c."audience", e."userId", COUNT(*) AS emails, COUNT(*) FILTER (WHERE c."createdBy" = 'Automático') AS automatic,
        BOOL_OR(e."deliveredAt" IS NOT NULL) AS delivered, BOOL_OR(e."bouncedAt" IS NOT NULL) AS bounced, BOOL_OR(e."clickedAt" IS NOT NULL) AS clicked,
        BOOL_OR(${converted}) AS converted, BOOL_OR(${paid}) AS paid, MAX(e."createdAt") AS last
      FROM "email_send" e JOIN "email_campaign" c ON c."id" = e."campaignId" JOIN "user" u ON u."id" = e."userId" AND NOT u."isTest"
      WHERE c."audience" IN (${Prisma.join(Object.keys(GOALS))}) AND NOT e."failed" AND e."createdAt" >= ${range.from} AND e."createdAt" < ${range.to}
      GROUP BY 1, 2
    )
    SELECT "audience", COUNT(*) AS people, SUM(emails)::bigint AS emails, SUM(automatic)::bigint AS automatic, COUNT(*) FILTER (WHERE delivered) AS delivered,
      COUNT(*) FILTER (WHERE bounced) AS bounced, COUNT(*) FILTER (WHERE clicked) AS clicked, COUNT(*) FILTER (WHERE converted) AS converted, COUNT(*) FILTER (WHERE paid) AS paid,
      COUNT(*) FILTER (WHERE NOT converted AND last > ${new Date(now.getTime() - CONVERSION_DAYS * 86_400_000)}) AS waiting
    FROM per GROUP BY 1`
  return rows.map(({ audience, ...n }) => ({ audience, ...Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Number(v)])) }) as ReactivationResult)
}
