import "server-only"
import { cache } from "react"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { addDays, startOfMonth, startOfWeek } from "@/lib/dates"
import { ADMIN_TZ, type AdminRange } from "@/lib/admin-range"

// Activación y retención. Cuenta personas que llegaron a usar OrdenSimple por su cuenta: quedan fuera las cuentas de
// prueba y los empleados que entraron invitados a un negocio ajeno.

/** Días distintos con ventas para decir que alguien usa la app de forma recurrente. */
export const RECURRING_DAYS = 3

/** Personas del período (tabla p), sin cuentas de prueba ni quienes solo trabajan en el negocio de otro. */
export const people = (from: Date, to: Date) => Prisma.sql`
  SELECT u."id", u."createdAt" FROM "user" u
  WHERE u."createdAt" >= ${from} AND u."createdAt" < ${to} AND NOT u."isTest"
    AND (NOT EXISTS (SELECT 1 FROM "business_member" m WHERE m."userId" = u."id")
      OR EXISTS (SELECT 1 FROM "business_member" m WHERE m."userId" = u."id" AND m."role" = 'OWNER'))`

export const localDay = (column: Prisma.Sql) => Prisma.sql`(${column} AT TIME ZONE 'UTC') AT TIME ZONE ${ADMIN_TZ}`

/** Las mismas personas que `people`, para las listas de Usuarios. */
export const OWN_PEOPLE: Prisma.UserWhereInput = { isTest: false, OR: [{ memberships: { none: {} } }, { memberships: { some: { role: "OWNER" } } }] }

/** Hasta dónde llegó cada persona del período (tabla f). Con `until`, lo que había hecho hasta ese momento. */
const flags = (from: Date, to: Date, until: Date) => Prisma.sql`
  p AS (${people(from, to)}),
  own AS (
    SELECT p."id", m."businessId" FROM p
    JOIN "business_member" m ON m."userId" = p."id" AND m."role" = 'OWNER'
    JOIN "business" b ON b."id" = m."businessId" AND b."onboardingCompleted" AND b."createdAt" < ${until}
  ),
  sales AS (
    SELECT own."id", MIN(s."createdAt") AS first, COUNT(DISTINCT (${localDay(Prisma.sql`s."createdAt"`)})::date) AS days
    FROM own JOIN "sale" s ON s."businessId" = own."businessId" AND s."returnOfId" IS NULL AND s."createdAt" < ${until}
    GROUP BY own."id"
  ),
  f AS (
    SELECT p."id", p."createdAt", sales.first, TRUE AS cuenta,
      EXISTS (SELECT 1 FROM own WHERE own."id" = p."id") AS negocio,
      sales.first IS NOT NULL AS venta,
      COALESCE(sales.days, 0) >= ${RECURRING_DAYS} AS recurrente,
      EXISTS (SELECT 1 FROM own JOIN "subscription" x ON x."businessId" = own."businessId"
        WHERE own."id" = p."id" AND x."lastChargedAt" IS NOT NULL AND x."createdAt" < ${until}) AS pago
    FROM p LEFT JOIN sales ON sales."id" = p."id"
  )`

export const FUNNEL_STEPS = [
  { key: "cuenta", label: "Crearon su cuenta", missing: "" },
  { key: "negocio", label: "Configuraron su negocio", missing: "No configuraron su negocio" },
  { key: "venta", label: "Anotaron su primera venta", missing: "Configuraron, pero no venden" },
  { key: "recurrente", label: `Vendieron ${RECURRING_DAYS} días o más`, missing: `Vendieron menos de ${RECURRING_DAYS} días` },
  { key: "pago", label: "Pagaron su plan", missing: "Usan la app, pero no pagan" },
] as const
export type FunnelStep = (typeof FUNNEL_STEPS)[number]["key"]
const column = (step: FunnelStep) => Prisma.raw(`f.${step}`)
/** Llegaron al paso anterior y no a este. */
const stuck = (step: FunnelStep) => {
  const i = FUNNEL_STEPS.findIndex((s) => s.key === step)
  return i > 0 ? Prisma.sql`${column(FUNNEL_STEPS[i - 1].key)} AND NOT ${column(step)}` : Prisma.sql`FALSE`
}

/**
 * Embudo de activación: de la cuenta nueva al primer pago. Cada paso cuenta personas, no negocios. Para comparar con el
 * período anterior se pasa `until`: así ambos grupos tuvieron el mismo tiempo para avanzar.
 */
export const getActivationFunnel = cache(async (from: Date, to: Date, until: Date = new Date()) => {
  const [r] = await db.$queryRaw<(Record<string, bigint> & { hours: number | null })[]>`
    WITH ${flags(from, to, until)}
    SELECT ${Prisma.join(FUNNEL_STEPS.flatMap((s) => [
      Prisma.sql`COUNT(*) FILTER (WHERE ${column(s.key)}) AS ${Prisma.raw(`"${s.key}"`)}`,
      Prisma.sql`COUNT(*) FILTER (WHERE ${stuck(s.key)}) AS ${Prisma.raw(`"sin_${s.key}"`)}`,
    ]))},
      (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM f.first - f."createdAt") / 3600) FILTER (WHERE f.first IS NOT NULL))::float8 AS hours
    FROM f`
  const n = (key: string) => Number(r?.[key] ?? 0)
  return {
    steps: FUNNEL_STEPS.map((s) => ({ ...s, count: n(s.key), stuck: n(`sin_${s.key}`) })),
    of: Object.fromEntries(FUNNEL_STEPS.map((s) => [s.key, n(s.key)])) as Record<FunnelStep, number>,
    /** Mediana de horas entre la cuenta y la primera venta. */
    hoursToFirstSale: r?.hours ?? null,
  }
})

/** El embudo del período y el del anterior, visto a la misma altura. */
export async function getFunnelComparison(range: AdminRange, now = new Date()) {
  const shift = range.from.getTime() - range.previous.from.getTime()
  const [current, previous] = await Promise.all([
    getActivationFunnel(range.from, range.to),
    getActivationFunnel(range.previous.from, range.previous.to, new Date(now.getTime() - shift)),
  ])
  return { current, previous }
}

/** Quiénes llegaron a un paso, o quiénes se quedaron justo antes (`missing`). */
export async function funnelPeople(range: Pick<AdminRange, "from" | "to">, step: FunnelStep, missing: boolean) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    WITH ${flags(range.from, range.to, new Date())} SELECT f."id" FROM f WHERE ${missing ? stuck(step) : column(step)}`
  return rows.map((r) => r.id)
}

export type ActivationFunnel = Awaited<ReturnType<typeof getActivationFunnel>>
export type CohortUnit = "semana" | "mes"

const COHORTS = { semana: 8, mes: 6 } as const

/** Retención: de quienes llegaron cada semana (o mes), cuántos anotaron ventas en cada período siguiente. */
export async function getCohorts(unit: CohortUnit, now = new Date()) {
  const size = COHORTS[unit]
  const start = (back: number) => (unit === "mes" ? startOfMonth(now, ADMIN_TZ, -back) : addDays(startOfWeek(now, ADMIN_TZ), -7 * back, ADMIN_TZ))
  const starts = Array.from({ length: size }, (_, i) => start(size - 1 - i))
  const bounds = [...starts, now]
  const index = (column: Prisma.Sql) => Prisma.sql`width_bucket(${column}, ARRAY[${Prisma.join(starts.map((d) => Prisma.sql`${d}::timestamp`))}]) - 1`
  const rows = await db.$queryRaw<{ cohort: number; period: number | null; people: bigint }[]>`
    WITH p AS (${people(starts[0], now)}),
    c AS (SELECT p."id", ${index(Prisma.sql`p."createdAt"`)} AS cohort FROM p),
    act AS (
      SELECT DISTINCT c."id", c.cohort, ${index(Prisma.sql`s."createdAt"`)} AS period
      FROM c JOIN "business_member" m ON m."userId" = c."id" AND m."role" = 'OWNER'
      JOIN "sale" s ON s."businessId" = m."businessId" AND s."createdAt" >= ${starts[0]}
    )
    SELECT cohort, NULL::int AS period, COUNT(*) AS people FROM c GROUP BY cohort
    UNION ALL
    SELECT cohort, period, COUNT(*) FROM act GROUP BY cohort, period`
  return starts
    .map((from, i) => ({
      from,
      to: bounds[i + 1],
      size: Number(rows.find((r) => r.cohort === i && r.period === null)?.people ?? 0),
      // Período 0: el mismo en que llegaron. El último todavía está en curso.
      periods: Array.from({ length: size - i }, (_, k) => Number(rows.find((r) => r.cohort === i && r.period === i + k)?.people ?? 0)),
    }))
    .reverse()
}

export type Cohort = Awaited<ReturnType<typeof getCohorts>>[number]
