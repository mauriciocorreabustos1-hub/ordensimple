import "server-only"
import { cache } from "react"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import type { AdminRange } from "@/lib/admin-range"
import { addDays, startOfDay, toDateKey } from "@/lib/dates"
import { realBusiness } from "@/server/queries/income"

const TZ = "America/Santiago"
export const ADMIN_PAGE_SIZE = 25

/** La foto de hoy y lo que pasó en el período, sin las cuentas de prueba. */
export const getAdminStats = cache(async (range: AdminRange) => {
  const now = new Date()
  const today = startOfDay(now, TZ)
  const d7 = addDays(today, -6, TZ)
  const d30 = addDays(today, -29, TZ)
  const real = { isTest: false }
  const inRange = { gte: range.from, lt: range.to }
  const [users, tests, usedToday, used7, used30, businesses, selling, newBusinesses, previousSignups, activity, days] = await Promise.all([
    db.user.count({ where: real }),
    db.user.count({ where: { isTest: true } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: today } } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: d7 } } }),
    db.user.count({ where: { ...real, lastActiveAt: { gte: d30 } } }),
    db.business.count({ where: { ...realBusiness, onboardingCompleted: true } }),
    db.business.count({ where: { ...realBusiness, sales: { some: { createdAt: { gte: d30 } } } } }),
    db.business.count({ where: { ...realBusiness, onboardingCompleted: true, createdAt: inRange } }),
    db.user.count({ where: { ...real, createdAt: { gte: range.previous.from, lt: range.previous.to } } }),
    Promise.all([
      db.sale.count({ where: { business: realBusiness, createdAt: inRange } }),
      db.expense.count({ where: { business: realBusiness, createdAt: inRange } }),
    ]),
    db.$queryRaw<{ day: string; count: bigint }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*) AS count
      FROM "user" WHERE NOT "isTest" AND "createdAt" >= ${range.from} AND "createdAt" < ${range.to} GROUP BY 1`,
  ])
  const byDay = new Map(days.map((d) => [d.day, Number(d.count)]))
  // Períodos largos: una barra por semana, para que se lea.
  const size = range.days > 45 ? (range.days > 210 ? 30 : 7) : 1
  const bars: { key: string; from: Date; to: Date; count: number }[] = []
  for (let i = 0; i < range.days; i += size) {
    const from = addDays(range.from, i, TZ)
    const last = Math.min(i + size, range.days) - 1
    let count = 0
    for (let k = i; k <= last; k++) count += byDay.get(toDateKey(addDays(range.from, k, TZ), TZ)) ?? 0
    bars.push({ key: toDateKey(from, TZ), from, to: addDays(range.from, last, TZ), count })
  }
  return { users, tests, usedToday, used7, used30, businesses, selling, newBusinesses, signups: bars.reduce((n, b) => n + b.count, 0), previousSignups, sales: activity[0], expenses: activity[1], bars, barDays: size }
})

/** Contadores del menú lateral: pocos y livianos, porque acompañan a todas las vistas. */
export const getNavCounts = cache(async () => {
  const now = new Date()
  const [tickets, errors, expired, unverified, sellers, review, waiting, unsent] = await Promise.all([
    db.supportTicket.count({ where: { status: "OPEN" } }),
    db.errorLog.count({ where: { createdAt: { gte: new Date(now.getTime() - 86_400_000) } } }),
    db.business.count({ where: { ...realBusiness, plan: { not: "FREE" }, planExpiresAt: { lte: now } } }),
    db.user.count({ where: { emailVerified: false, verifyRemindedAt: null } }),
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

/** Cuántas cuentas hay de cada rol (una persona con varios negocios cuenta en cada rol que tenga). */
export async function countUsersByRole() {
  const roles = ROLE_FILTERS.filter((r) => r.value !== "todos")
  const counts = await Promise.all(roles.map((r) => db.user.count({ where: roleWhere(r.value) })))
  return Object.fromEntries(roles.map((r, i) => [r.value, counts[i]])) as Record<Exclude<RoleFilter, "todos">, number>
}

export async function listAdminUsers({
  q,
  page,
  activity = "todos",
  role = "todos",
  all = false,
}: {
  q?: string
  page: number
  activity?: ActivityFilter
  role?: RoleFilter
  /** Todos los que coinciden, sin páginas (para descargar). */
  all?: boolean
}) {
  const today = startOfDay(new Date(), TZ)
  const byActivity =
    activity === "hoy"
      ? { lastActiveAt: { gte: today } }
      : activity === "semana"
        ? { lastActiveAt: { gte: addDays(today, -6, TZ) } }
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
