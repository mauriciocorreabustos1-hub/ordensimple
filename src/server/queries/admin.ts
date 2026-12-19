import "server-only"
import { cache } from "react"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { adminRange, type AdminRange } from "@/lib/admin-range"
import { addDays, startOfDay, toDateKey } from "@/lib/dates"
import { FUNNEL_STEPS, funnelPeople, OWN_PEOPLE } from "@/server/queries/growth"
import { realBusiness } from "@/server/queries/income"

const TZ = "America/Santiago"
export const ADMIN_PAGE_SIZE = 25

/** La foto de hoy, sin las cuentas de prueba. Lo que pasó en el período está en queries/kpis. */
export const getAdminStats = cache(async () => {
  const now = new Date()
  const today = startOfDay(now, TZ)
  const d7 = addDays(today, -6, TZ)
  const d30 = addDays(today, -29, TZ)
  const real = { isTest: false }
  const sold = (createdAt: Prisma.DateTimeFilter) => db.business.count({ where: { ...realBusiness, onboardingCompleted: true, sales: { some: { returnOfId: null, createdAt } } } })
  const [users, tests, usedToday, used7, used30, businesses, selling, sellingBefore] = await Promise.all([
    db.user.count({ where: real }),
    db.user.count({ where: { isTest: true } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: today } } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: d7 } } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: d30 } } }),
    db.business.count({ where: { ...realBusiness, onboardingCompleted: true } }),
    sold({ gte: d30 }),
    sold({ gte: addDays(d30, -30, TZ), lt: addDays(now, -30, TZ) }),
  ])
  return { users, tests, usedToday, used7, used30, businesses, selling, sellingBefore, last30: { desde: toDateKey(d30, TZ), hasta: toDateKey(today, TZ) } }
})

/** Contadores del menú lateral: pocos y livianos, porque acompañan a todas las vistas. */
export const getNavCounts = cache(async () => {
  const now = new Date()
  const [tickets, errors, expired, unverified, sellers, review, waiting, unsent] = await Promise.all([
    db.supportTicket.count({ where: { status: "OPEN" } }),
    db.errorLog.count({ where: { createdAt: { gte: new Date(now.getTime() - 86_400_000) } } }),
    db.business.count({ where: { ...realBusiness, plan: { not: "FREE" }, planExpiresAt: { lte: now } } }),
    db.user.count({ where: { isTest: false, emailVerified: false, verifyRemindedAt: null } }),
    db.seller.count({ where: { commissions: { some: { status: "PENDING", availableAt: { lte: now } } } } }),
    db.mlOrder.count({ where: { reviewReason: { not: null }, reviewedAt: null } }),
    db.mlOrder.count({ where: { pendingUnits: { gt: 0 }, reviewReason: null } }),
    db.activationCode.count({ where: { status: "RESERVED", sentAt: null, mlOrderId: { not: null } } }),
  ])
  return { tickets, errors, expired, unverified, sellers, licenses: review + waiting + unsent }
})
export type NavCounts = Awaited<ReturnType<typeof getNavCounts>>

export const ACTIVITY_FILTERS = [
  { value: "todos", label: "Todos" },
  { value: "hoy", label: "Activos hoy" },
  { value: "semana", label: "Activos 7 días" },
  { value: "mes", label: "Activos 30 días" },
  { value: "inactivos", label: "Sin entrar hace 14+ días" },
  { value: "sin-confirmar", label: "Correo sin confirmar" },
  { value: "prueba", label: "Cuentas de prueba" },
] as const
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number]["value"]

export const ROLE_FILTERS = [
  { value: "todos", label: "Todos los roles" },
  { value: "OWNER", label: "Dueños" },
  { value: "ADMIN", label: "Administradores" },
  { value: "EMPLOYEE", label: "Empleados" },
  { value: "ninguno", label: "Sin negocio" },
] as const
export type RoleFilter = (typeof ROLE_FILTERS)[number]["value"]

const roleWhere = (role: RoleFilter) =>
  role === "ninguno" ? { memberships: { none: {} } } : role === "todos" ? {} : { memberships: { some: { role } } }

/**
 * Los filtros de la lista de usuarios, leídos de la dirección. `registro=periodo` deja a quienes llegaron en las fechas;
 * `paso` a quienes alcanzaron un paso del embudo, y con `falta=1` a quienes se quedaron justo antes.
 */
export function userFilters(params: Record<string, string | string[] | undefined>) {
  const text = (k: string) => (typeof params[k] === "string" ? params[k] : "")
  const step = FUNNEL_STEPS.find((s) => s.key === params.paso && s.key !== "cuenta") ?? null
  return {
    q: text("q").trim().slice(0, 100),
    activity: (ACTIVITY_FILTERS.some((a) => a.value === params.actividad) ? params.actividad : "todos") as ActivityFilter,
    role: (ROLE_FILTERS.some((r) => r.value === params.rol) ? params.rol : "todos") as RoleFilter,
    range: step || params.registro === "periodo" ? adminRange(params) : null,
    step,
    missing: Boolean(step) && params.falta === "1",
  }
}
export type UserFilters = ReturnType<typeof userFilters>

/** Los mismos filtros para un enlace. */
export function userFilterParams({ q, activity, role, range, step, missing }: UserFilters) {
  return new URLSearchParams({
    ...(q ? { q } : {}),
    ...(activity !== "todos" ? { actividad: activity } : {}),
    ...(role !== "todos" ? { rol: role } : {}),
    ...(range ? { registro: "periodo", desde: range.desde, hasta: range.hasta } : {}),
    ...(step ? { paso: step.key } : {}),
    ...(missing ? { falta: "1" } : {}),
  })
}

/** Cuántas cuentas hay de cada rol (una persona con varios negocios cuenta en cada rol que tenga). */
export async function countUsersByRole() {
  const roles = ROLE_FILTERS.filter((r) => r.value !== "todos")
  const counts = await Promise.all(roles.map((r) => db.user.count({ where: { ...roleWhere(r.value), isTest: false } })))
  return Object.fromEntries(roles.map((r, i) => [r.value, counts[i]])) as Record<Exclude<RoleFilter, "todos">, number>
}

export async function listAdminUsers({
  q,
  page,
  activity = "todos",
  role = "todos",
  range = null,
  step = null,
  missing = false,
  all = false,
}: {
  q?: string
  page: number
  activity?: ActivityFilter
  role?: RoleFilter
  range?: AdminRange | null
  step?: UserFilters["step"]
  missing?: boolean
  /** Todos los que coinciden, sin páginas (para descargar). */
  all?: boolean
}) {
  const today = startOfDay(new Date(), TZ)
  const byActivity =
    activity === "hoy"
      ? { lastActiveAt: { gte: today } }
      : activity === "semana"
        ? { lastActiveAt: { gte: addDays(today, -6, TZ) } }
        : activity === "mes"
          ? { lastActiveAt: { gte: addDays(today, -29, TZ) } }
          : activity === "inactivos"
            ? { OR: [{ lastActiveAt: null }, { lastActiveAt: { lt: addDays(today, -13, TZ) } }] }
            : activity === "sin-confirmar"
              ? { emailVerified: false }
              : activity === "prueba"
                ? { isTest: true }
                : {}
  const where = {
    AND: [
      q
        ? {
            OR: [
              { email: { contains: q, mode: "insensitive" as const } },
              { name: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {},
      byActivity,
      roleWhere(role),
      // Las cuentas de prueba no están en ninguna cifra: aparecen al buscarlas o con su propio filtro.
      q || activity === "prueba" ? {} : { isTest: false },
      range && !step ? { createdAt: { gte: range.from, lt: range.to } } : {},
      // Sin elegir un rol, el período cuenta lo mismo que “Cuentas nuevas”: no suma a los empleados invitados.
      range && !step && role === "todos" ? OWN_PEOPLE : {},
      range && step ? { id: { in: await funnelPeople(range, step.key, missing) } } : {},
    ],
  }

  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: [activity === "todos" ? { createdAt: "desc" } : { lastActiveAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      skip: all ? 0 : (page - 1) * ADMIN_PAGE_SIZE,
      take: all ? 10_000 : ADMIN_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        isTest: true,
        createdAt: true,
        marketingOptIn: true,
        signupSource: true,
        signupCampaign: true,
        lastActiveAt: true,
        _count: { select: { adminNotes: true } },
        sessions: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true, userAgent: true } },
        memberships: {
          select: {
            role: true,
            business: {
              select: {
                id: true,
                name: true,
                planExpiresAt: true,
                discountPercent: true,
                extraProducts: true,
                extraMembers: true,
                type: true,
                plan: true,
                onboardingCompleted: true,
                _count: { select: { sales: true, expenses: true, products: true, members: true } },
              },
            },
          },
        },
      },
    }),
  ])

  return { total, rows, pages: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) }
}

export type AdminUserRow = Awaited<ReturnType<typeof listAdminUsers>>["rows"][number]

export type BusinessActivity = {
  lastSaleAt: Date | null
  sales30: number
  total30: number
  /** Días distintos con ventas en los últimos 30 días. */
  days30: number
  bestProduct: { name: string; revenue: number; qty: number } | null
}

/** Cómo usa la app cada negocio: última venta, ventas de los últimos 30 días y su producto estrella (90 días). */
export async function getBusinessActivity(businessIds: string[]) {
  const out = new Map<string, BusinessActivity>()
  if (!businessIds.length) return out
  const today = startOfDay(new Date(), TZ)
  const d30 = addDays(today, -29, TZ)
  const d90 = addDays(today, -89, TZ)
  const [last, recent, best] = await Promise.all([
    db.sale.groupBy({ by: ["businessId"], where: { businessId: { in: businessIds } }, _max: { date: true } }),
    db.$queryRaw<{ businessId: string; sales: bigint; total: bigint | null; days: bigint }[]>`
      SELECT "businessId", COUNT(*) AS sales, SUM("total") AS total,
             COUNT(DISTINCT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD')) AS days
      FROM "sale"
      WHERE "businessId" IN (${Prisma.join(businessIds)}) AND "date" >= ${d30}
      GROUP BY "businessId"`,
    db.$queryRaw<{ businessId: string; name: string; revenue: bigint; qty: bigint }[]>`
      SELECT DISTINCT ON (s."businessId") s."businessId", i."description" AS name, SUM(i."subtotal") AS revenue, SUM(i."quantity") AS qty
      FROM "sale_item" i JOIN "sale" s ON s."id" = i."saleId"
      WHERE s."businessId" IN (${Prisma.join(businessIds)}) AND s."date" >= ${d90} AND i."productId" IS NOT NULL
      GROUP BY s."businessId", i."description"
      ORDER BY s."businessId", SUM(i."subtotal") DESC`,
  ])
  for (const id of businessIds) out.set(id, { lastSaleAt: null, sales30: 0, total30: 0, days30: 0, bestProduct: null })
  for (const r of last) out.get(r.businessId)!.lastSaleAt = r._max.date
  for (const r of recent) Object.assign(out.get(r.businessId)!, { sales30: Number(r.sales), total30: Number(r.total ?? 0), days30: Number(r.days) })
  for (const r of best) out.get(r.businessId)!.bestProduct = { name: r.name, revenue: Number(r.revenue), qty: Number(r.qty) }
  return out
}

export const ERRORS_PAGE_SIZE = 20

export async function listErrors(page: number) {
  const [rows, total] = await Promise.all([
    db.errorLog.findMany({ orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * ERRORS_PAGE_SIZE, take: ERRORS_PAGE_SIZE, select: { id: true, source: true, message: true, digest: true, path: true, method: true, createdAt: true } }),
    db.errorLog.count(),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / ERRORS_PAGE_SIZE)) }
}

export async function listCoupons() {
  const [coupons, paid] = await Promise.all([
    db.coupon.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { redemptions: true } } } }),
    // Lo que pagaron los negocios después de usar cada código.
    db.$queryRaw<{ couponId: string; paid: bigint }[]>`
      SELECT r."couponId", SUM(p."amount") AS paid FROM "coupon_redemption" r
      JOIN "subscription_payment" p ON p."businessId" = r."businessId" AND p."chargedAt" >= r."createdAt" AND p."currency" = 'CLP'
      GROUP BY r."couponId"`,
  ])
  const byId = new Map(paid.map((p) => [p.couponId, Number(p.paid)]))
  return coupons.map((c) => ({ ...c, paid: byId.get(c.id) ?? 0 }))
}
