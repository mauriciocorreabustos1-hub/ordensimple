import "server-only"
import { cache } from "react"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { ADMIN_TZ, adminRange, type AdminRange } from "@/lib/admin-range"
import { rate } from "@/lib/admin-goals"
import { addDays, daysInMonth, startOfDay, startOfMonth, toDateKey, toMonthKey, zonedParts } from "@/lib/dates"
import { getActivationFunnel, localDay, people } from "@/server/queries/growth"

// Indicadores del período. Cada uno se define una sola vez: de aquí salen la cifra, el gráfico, la comparación con el
// período anterior y la lista de negocios que hay detrás.

/** Qué negocios muestra Salud de clientes al abrir un indicador. `units`: cada negocio suma más de uno. */
export const BUSINESS_EVENTS = {
  nuevos: { label: "Negocios nuevos", units: null },
  partieron: { label: "Primera venta", units: null },
  ventas: { label: "Anotaron ventas", units: ["venta anotada", "ventas anotadas"] },
  gastos: { label: "Anotaron gastos", units: ["gasto anotado", "gastos anotados"] },
  pagan: { label: "Empezaron a pagar", units: null },
} as const
export type BusinessEvent = keyof typeof BUSINESS_EVENTS
export const BUSINESS_EVENT_KEYS = Object.keys(BUSINESS_EVENTS) as BusinessEvent[]

/** Negocio y momento de cada hecho, sin cuentas de prueba ni devoluciones. */
const events: Record<BusinessEvent, Prisma.Sql> = {
  nuevos: Prisma.sql`SELECT "id" AS business, "createdAt" AS at FROM "business"`,
  partieron: Prisma.sql`SELECT "businessId" AS business, MIN("createdAt") AS at FROM "sale" WHERE "returnOfId" IS NULL GROUP BY 1`,
  ventas: Prisma.sql`SELECT "businessId" AS business, "createdAt" AS at FROM "sale" WHERE "returnOfId" IS NULL`,
  gastos: Prisma.sql`SELECT "businessId" AS business, "createdAt" AS at FROM "expense" WHERE NOT "automatic"`,
  // El inicio de la primera suscripción que llegó a cobrarse.
  pagan: Prisma.sql`SELECT "businessId" AS business, MIN("createdAt") AS at FROM "subscription" WHERE "lastChargedAt" IS NOT NULL GROUP BY 1`,
}
const real = (business: Prisma.Sql) => Prisma.sql`
  EXISTS (SELECT 1 FROM "business" b WHERE b."id" = ${business} AND b."onboardingCompleted")
  AND NOT EXISTS (SELECT 1 FROM "business_member" m JOIN "user" u ON u."id" = m."userId" WHERE m."businessId" = ${business} AND m."role" = 'OWNER' AND u."isTest")`

/** Cuántas veces pasó en cada negocio durante el período. */
export async function businessesWith(event: BusinessEvent, { from, to }: Pick<AdminRange, "from" | "to">) {
  const rows = await db.$queryRaw<{ business: string; n: bigint }[]>`
    SELECT e.business, COUNT(*) AS n FROM (${events[event]}) e WHERE e.at >= ${from} AND e.at < ${to} AND ${real(Prisma.sql`e.business`)} GROUP BY 1`
  return new Map(rows.map((r) => [r.business, Number(r.n)]))
}

export const KPIS = {
  cuentas: { label: "Cuentas nuevas", hint: "Personas que crearon su cuenta, sin los empleados invitados por un negocio.", money: false, href: "/admin/usuarios?registro=periodo" },
  partieron: { label: "Primera venta", hint: "Negocios que anotaron su primera venta en el período, sin importar cuándo llegaron.", money: false, href: "/admin/clientes?ver=partieron" },
  ventas: { label: "Ventas anotadas", hint: "Ventas que anotaron todos los negocios, sin devoluciones.", money: false, href: "/admin/clientes?ver=ventas" },
  pagan: { label: "Empezaron a pagar", hint: "Negocios con su primera suscripción cobrada, según el día en que la contrataron.", money: false, href: "/admin/clientes?ver=pagan" },
  cobrado: { label: "Cobrado", hint: "Cobros de planes aprobados por Mercado Pago.", money: true, href: "/admin/ingresos#pagos" },
  nuevos: { label: "Negocios nuevos", hint: "", money: false, href: "/admin/clientes?ver=nuevos" },
  gastos: { label: "Gastos anotados", hint: "", money: false, href: "/admin/clientes?ver=gastos" },
} as const
export type Kpi = keyof typeof KPIS
/** Los que tienen gráfico en el Resumen, en el orden en que una persona avanza. */
export const CHART_KPIS = ["cuentas", "partieron", "ventas", "pagan", "cobrado"] as const satisfies readonly Kpi[]

/** La dirección de un indicador con las fechas puestas. */
export function withRange(href: string, range: Pick<AdminRange, "desde" | "hasta">) {
  const [path, hash] = href.split("#")
  return `${path}${path.includes("?") ? "&" : "?"}desde=${range.desde}&hasta=${range.hasta}${hash ? `#${hash}` : ""}`
}

export type KpiSeries = { total: number; previous: number; bars: { from: Date; to: Date; value: number; previous: number }[] }

/** Todos los indicadores del período y del anterior, por día, semana o tramos de 30 días según lo largo que sea. */
export const getKpis = cache(async (range: AdminRange) => {
  const { from, to, previous } = range
  const within = (at: Prisma.Sql) => Prisma.sql`((${at} >= ${previous.from} AND ${at} < ${previous.to}) OR (${at} >= ${from} AND ${at} < ${to}))`
  const day = (at: Prisma.Sql) => Prisma.sql`to_char(${localDay(at)}, 'YYYY-MM-DD')`
  const at = Prisma.sql`e.at`
  const created = Prisma.sql`p."createdAt"`
  const charged = Prisma.sql`s."chargedAt"`
  const rows = await db.$queryRaw<{ kpi: Kpi; day: string; value: bigint }[]>`
    SELECT 'cuentas' AS kpi, ${day(created)} AS day, COUNT(*) AS value FROM (${people(previous.from, to)}) p WHERE ${within(created)} GROUP BY 2
    UNION ALL
    SELECT 'cobrado', ${day(charged)}, SUM(s."amount")::bigint FROM "subscription_payment" s
      WHERE ${within(charged)} AND s."currency" = 'CLP' AND NOT EXISTS (
        SELECT 1 FROM "business_member" m JOIN "user" u ON u."id" = m."userId" WHERE m."businessId" = s."businessId" AND m."role" = 'OWNER' AND u."isTest")
      GROUP BY 2
    UNION ALL
    ${Prisma.join(BUSINESS_EVENT_KEYS.map((k) => Prisma.sql`SELECT ${k}, ${day(at)}, COUNT(*) FROM (${events[k]}) e WHERE ${within(at)} AND ${real(Prisma.sql`e.business`)} GROUP BY 2`), " UNION ALL ")}`
  const byDay = new Map(rows.map((r) => [`${r.kpi}|${r.day}`, Number(r.value)]))
  // Períodos largos: una barra por semana, para que se lea.
  const size = range.days > 45 ? (range.days > 210 ? 30 : 7) : 1
  const key = (start: Date, i: number) => toDateKey(addDays(start, i, ADMIN_TZ), ADMIN_TZ)
  const series = Object.fromEntries(
    (Object.keys(KPIS) as Kpi[]).map((kpi) => {
      const bars: KpiSeries["bars"] = []
      for (let i = 0; i < range.days; i += size) {
        const last = Math.min(i + size, range.days) - 1
        let value = 0
        let before = 0
        for (let k = i; k <= last; k++) {
          value += byDay.get(`${kpi}|${key(from, k)}`) ?? 0
          before += byDay.get(`${kpi}|${key(previous.from, k)}`) ?? 0
        }
        bars.push({ from: addDays(from, i, ADMIN_TZ), to: addDays(from, last, ADMIN_TZ), value, previous: before })
      }
      return [kpi, { total: bars.reduce((n, b) => n + b.value, 0), previous: bars.reduce((n, b) => n + b.previous, 0), bars }]
    }),
  ) as Record<Kpi, KpiSeries>
  return { series, barDays: size }
})

// ─── Metas del mes ──────────────────────────────────────────────────────────

export type Goals = { signups: number | null; activation: number | null; conversion: number | null }

/** La meta del mes en curso (o la última que se fijó), cómo va y cómo cerró el mes pasado. */
export async function getMonthGoals(now = new Date()) {
  const start = startOfMonth(now, ADMIN_TZ)
  const last = startOfMonth(now, ADMIN_TZ, -1)
  const [row, current, before] = await Promise.all([
    db.adminGoal.findFirst({ where: { month: { lte: toMonthKey(now, ADMIN_TZ) } }, orderBy: { month: "desc" } }),
    getActivationFunnel(start, addDays(startOfDay(now, ADMIN_TZ), 1, ADMIN_TZ)),
    getActivationFunnel(last, start),
  ])
  const goals: Goals = { signups: row?.signups ?? null, activation: row?.activation ?? null, conversion: row?.conversion ?? null }
  return {
    goals,
    updatedBy: row?.updatedBy ?? null,
    month: start,
    days: daysInMonth(now, ADMIN_TZ),
    /** Días del mes que ya pasaron, con decimales: a mediodía del 10 van 9,5. */
    elapsed: zonedParts(now, ADMIN_TZ).day - 1 + (now.getTime() - startOfDay(now, ADMIN_TZ).getTime()) / 86_400_000,
    range: adminRange({ desde: toDateKey(start, ADMIN_TZ) }, 30, now),
    current: current.of,
    last: { of: before.of, activation: rate(before.of.venta, before.of.cuenta), conversion: rate(before.of.pago, before.of.cuenta) },
  }
}
export type MonthGoals = Awaited<ReturnType<typeof getMonthGoals>>
