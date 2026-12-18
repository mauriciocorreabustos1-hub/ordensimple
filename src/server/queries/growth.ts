import "server-only"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { addDays, startOfMonth, startOfWeek } from "@/lib/dates"
import { ADMIN_TZ, type AdminRange } from "@/lib/admin-range"

// Activación y retención. Cuenta personas que llegaron a usar OrdenSimple por su cuenta: quedan fuera las cuentas de
// prueba y los empleados que entraron invitados a un negocio ajeno.

/** Días distintos con ventas para decir que alguien usa la app de forma recurrente. */
export const RECURRING_DAYS = 3

/** Personas del período (tabla p), sin cuentas de prueba ni quienes solo trabajan en el negocio de otro. */
const people = (from: Date, to: Date) => Prisma.sql`
  SELECT u."id", u."createdAt" FROM "user" u
  WHERE u."createdAt" >= ${from} AND u."createdAt" < ${to} AND NOT u."isTest"
    AND (NOT EXISTS (SELECT 1 FROM "business_member" m WHERE m."userId" = u."id")
      OR EXISTS (SELECT 1 FROM "business_member" m WHERE m."userId" = u."id" AND m."role" = 'OWNER'))`

const localDay = (column: Prisma.Sql) => Prisma.sql`(${column} AT TIME ZONE 'UTC') AT TIME ZONE ${ADMIN_TZ}`

/** Embudo de activación: de la cuenta nueva al primer pago. Cada paso cuenta personas, no negocios. */
export async function getActivationFunnel({ from, to }: Pick<AdminRange, "from" | "to">) {
  const [r] = await db.$queryRaw<{ signups: bigint; onboarded: bigint; first_sale: bigint; recurring: bigint; paid: bigint; hours: number | null }[]>`
    WITH p AS (${people(from, to)}),
    own AS (
      SELECT p."id", m."businessId", b."onboardingCompleted" FROM p
      JOIN "business_member" m ON m."userId" = p."id" AND m."role" = 'OWNER'
      JOIN "business" b ON b."id" = m."businessId"
    ),
    sales AS (
      SELECT own."id", MIN(s."createdAt") AS first, COUNT(DISTINCT (${localDay(Prisma.sql`s."createdAt"`)})::date) AS days
      FROM own JOIN "sale" s ON s."businessId" = own."businessId" AND s."returnOfId" IS NULL
      GROUP BY own."id"
    )
    SELECT COUNT(*) AS signups,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM own WHERE own."id" = p."id" AND own."onboardingCompleted")) AS onboarded,
      COUNT(sales.first) AS first_sale,
      COUNT(*) FILTER (WHERE sales.days >= ${RECURRING_DAYS}) AS recurring,
      COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM own JOIN "subscription" x ON x."businessId" = own."businessId" WHERE own."id" = p."id" AND x."lastChargedAt" IS NOT NULL)) AS paid,
      (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM sales.first - p."createdAt") / 3600) FILTER (WHERE sales.first IS NOT NULL))::float8 AS hours
    FROM p LEFT JOIN sales ON sales."id" = p."id"`
  const n = (v: bigint | undefined) => Number(v ?? 0)
  return {
    steps: [
      { key: "cuenta", label: "Crearon su cuenta", count: n(r?.signups) },
      { key: "negocio", label: "Configuraron su negocio", count: n(r?.onboarded) },
      { key: "venta", label: "Anotaron su primera venta", count: n(r?.first_sale) },
      { key: "recurrente", label: `Vendieron ${RECURRING_DAYS} días o más`, count: n(r?.recurring) },
      { key: "pago", label: "Pagaron su plan", count: n(r?.paid) },
    ],
    /** Mediana de horas entre la cuenta y la primera venta. */
    hoursToFirstSale: r?.hours ?? null,
  }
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
