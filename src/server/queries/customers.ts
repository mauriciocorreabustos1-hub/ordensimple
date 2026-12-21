import "server-only"
import type { Plan } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { addDays, startOfDay, toDateKey } from "@/lib/dates"
import { ADMIN_TZ } from "@/lib/admin-range"
import { CUSTOMER_KIND_KEYS, customerKind, type CustomerKind } from "@/lib/customer-kind"
import { HEALTH_LEVEL_KEYS, healthScore, type HealthLevel } from "@/lib/health-score"

const DAY = 86_400_000

type Row = {
  id: string
  name: string
  type: string | null
  plan: Plan
  planExpiresAt: Date | null
  licenseCodeId: string | null
  ownerId: string
  owner: string
  createdAt: Date
  isTest: boolean
  seen: Date | null
  subs: { status: string; lastChargedAt: string | null }[] | null
  lastSale: Date | null
  sales30: bigint | null
  prev30: bigint | null
  days30: bigint | null
  breadth: number
}

/**
 * Todos los negocios con su tipo de cliente y su salud, en una sola consulta agregada (una fila por negocio). Las ventas se
 * miran por la fecha en que se anotaron: lo que importa es si la persona está usando la app.
 */
async function loadCustomers(now: Date) {
  const today = startOfDay(now, ADMIN_TZ)
  const d30 = addDays(today, -29, ADMIN_TZ)
  const d60 = addDays(today, -59, ADMIN_TZ)
  const rows = await db.$queryRaw<Row[]>`
    SELECT b."id", b."name", b."type", b."plan"::text AS plan, b."planExpiresAt", b."licenseCodeId",
      o."id" AS "ownerId", o."name" AS owner, o."createdAt", o."isTest", seen.at AS seen, subs.list AS subs,
      s.last AS "lastSale", s.sales30, s.prev30, s.days30,
      (CASE WHEN EXISTS (SELECT 1 FROM "product" x WHERE x."businessId" = b."id") THEN 1 ELSE 0 END
        + CASE WHEN EXISTS (SELECT 1 FROM "expense" x WHERE x."businessId" = b."id" AND NOT x."automatic" AND x."date" >= ${d30}) THEN 1 ELSE 0 END
        + CASE WHEN EXISTS (SELECT 1 FROM "customer" x WHERE x."businessId" = b."id") THEN 1 ELSE 0 END
        + CASE WHEN seen.members > 1 THEN 1 ELSE 0 END
        + CASE WHEN EXISTS (SELECT 1 FROM "feature_usage" x WHERE x."businessId" = b."id" AND x."day" >= ${toDateKey(d30, ADMIN_TZ)}) THEN 1 ELSE 0 END) AS breadth
    FROM "business" b
    JOIN LATERAL (
      SELECT u."id", u."name", u."createdAt", u."isTest" FROM "business_member" m JOIN "user" u ON u."id" = m."userId"
      WHERE m."businessId" = b."id" AND m."role" = 'OWNER' ORDER BY m."createdAt" LIMIT 1
    ) o ON TRUE
    JOIN LATERAL (
      SELECT MAX(u."lastActiveAt") AS at, COUNT(*) AS members FROM "business_member" m JOIN "user" u ON u."id" = m."userId" WHERE m."businessId" = b."id"
    ) seen ON TRUE
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object('status', x."status", 'lastChargedAt', x."lastChargedAt")) AS list FROM "subscription" x WHERE x."businessId" = b."id"
    ) subs ON TRUE
    LEFT JOIN (
      SELECT "businessId", MAX("createdAt") AS last,
        COUNT(*) FILTER (WHERE "createdAt" >= ${d30}) AS sales30,
        COUNT(*) FILTER (WHERE "createdAt" >= ${d60} AND "createdAt" < ${d30}) AS prev30,
        COUNT(DISTINCT (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${ADMIN_TZ})::date) FILTER (WHERE "createdAt" >= ${d30}) AS days30
      FROM "sale" WHERE "returnOfId" IS NULL GROUP BY "businessId"
    ) s ON s."businessId" = b."id"
    WHERE b."onboardingCompleted"`
  return rows.map((r) => {
    const days = (d: Date | null) => (d ? Math.max(0, (now.getTime() - d.getTime()) / DAY) : null)
    const subscriptions = (r.subs ?? []).map((s) => ({ status: s.status, lastChargedAt: s.lastChargedAt ? new Date(s.lastChargedAt) : null }))
    return {
      id: r.id,
      name: r.name,
      type: r.type,
      plan: r.plan,
      planExpiresAt: r.planExpiresAt,
      owner: { id: r.ownerId, name: r.owner },
      seenAt: r.seen,
      lastSaleAt: r.lastSale,
      sales30: Number(r.sales30 ?? 0),
      kind: customerKind({ ...r, subscriptions }, now),
      health: healthScore({
        ageDays: days(r.createdAt) ?? 0,
        daysSinceSale: days(r.lastSale),
        daysSinceSeen: days(r.seen),
        activeDays30: Number(r.days30 ?? 0),
        sales30: Number(r.sales30 ?? 0),
        salesPrev30: Number(r.prev30 ?? 0),
        breadth: Number(r.breadth),
      }),
    }
  })
}

export type CustomerRow = Awaited<ReturnType<typeof loadCustomers>>[number]
export const CUSTOMERS_PAGE_SIZE = 25

/** Cuándo un cliente que paga necesita que alguien le escriba. */
const atRisk = (c: CustomerRow) => c.kind === "PAYING" && (c.health.level === "RIESGO" || c.health.level === "SIN_PARTIR")

/** Orden de la lista: primero quien paga o pagó y está peor. */
const URGENCY: Record<CustomerKind, number> = { PAYING: 0, ENDING: 1, LICENSE: 2, GIFT: 3, FREE: 4, TEST: 5 }

export async function listCustomers({ kind, level, q, page, risk = false, only }: { kind?: CustomerKind; level?: HealthLevel; q?: string; page: number; /** Solo los que pagan y están en riesgo. */ risk?: boolean; /** Solo estos negocios, con cuánto suma cada uno. */ only?: Map<string, number> }, now = new Date()) {
  const all = await loadCustomers(now)
  const real = all.filter((c) => c.kind !== "TEST")
  const term = q?.trim().toLowerCase()
  const rows = (kind === "TEST" ? all : real)
    .filter((c) => (!risk || atRisk(c)) && (!only || only.has(c.id)) && (!kind || c.kind === kind) && (!level || c.health.level === level) && (!term || c.name.toLowerCase().includes(term) || c.owner.name.toLowerCase().includes(term)))
    .sort((a, b) => (only ? only.get(b.id)! - only.get(a.id)! : 0) || URGENCY[a.kind] - URGENCY[b.kind] || a.health.score - b.health.score || a.name.localeCompare(b.name, "es"))
  const pages = Math.max(1, Math.ceil(rows.length / CUSTOMERS_PAGE_SIZE))
  const current = Math.min(page, pages)
  return {
    rows: rows.slice((current - 1) * CUSTOMERS_PAGE_SIZE, current * CUSTOMERS_PAGE_SIZE),
    total: rows.length,
    /** Con `only`: lo que suman los negocios de la lista. */
    sum: only ? rows.reduce((n, c) => n + only.get(c.id)!, 0) : 0,
    page: current,
    pages,
    kinds: Object.fromEntries(CUSTOMER_KIND_KEYS.map((k) => [k, all.filter((c) => c.kind === k).length])) as Record<CustomerKind, number>,
    levels: Object.fromEntries(HEALTH_LEVEL_KEYS.map((l) => [l, real.filter((c) => c.health.level === l).length])) as Record<HealthLevel, number>,
    /** Clientes que pagan y están en riesgo: lo primero que hay que mirar. */
    payingAtRisk: real.filter(atRisk).length,
  }
}
