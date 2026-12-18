import "server-only"
import { cache } from "react"
import type { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import type { AdminRange } from "@/lib/admin-range"
import { CUSTOMER_KIND_KEYS, customerKind, type CustomerKind } from "@/lib/customer-kind"
import { reconcile } from "@/lib/reconcile"
import { saasMetrics } from "@/lib/saas-metrics"

const DAY = 86_400_000
export const INCOME_PAGE_SIZE = 20

/** Negocios de cuentas que no son de prueba. */
export const realBusiness: Prisma.BusinessWhereInput = { members: { none: { role: "OWNER", user: { isTest: true } } } }
/** Cobros reales. El de un negocio ya eliminado sigue siendo plata que entró. */
const realPayment: Prisma.SubscriptionPaymentWhereInput = { currency: "CLP", OR: [{ businessId: null }, { business: realBusiness }] }

const sum = async (where: Prisma.SubscriptionPaymentWhereInput) => {
  const r = await db.subscriptionPayment.aggregate({ where: { AND: [realPayment, where] }, _sum: { amount: true }, _count: true })
  return { amount: r._sum.amount ?? 0, count: r._count }
}

/** Ingresos del período y la foto de hoy, con suscripciones, cobros y planes cruzados entre sí. */
export const getIncome = cache(async (range: Pick<AdminRange, "from" | "to" | "previous">) => {
  const now = new Date()
  const inRange = { gte: range.from, lt: range.to }
  const [businesses, collected, previous, last30, people, realTotal, testTotal] = await Promise.all([
    db.business.findMany({
      where: { OR: [{ plan: { not: "FREE" } }, { subscriptions: { some: {} } }] },
      select: {
        id: true,
        name: true,
        plan: true,
        planExpiresAt: true,
        licenseCodeId: true,
        members: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { userId: true, user: { select: { isTest: true } } } },
        subscriptions: {
          select: {
            id: true, plan: true, status: true, amount: true, fullAmount: true, currency: true, createdAt: true, lastChargedAt: true, cancelledAt: true,
            payments: { orderBy: { chargedAt: "desc" }, take: 3, select: { amount: true, chargedAt: true } },
          },
        },
      },
    }),
    sum({ chargedAt: inRange }),
    sum({ chargedAt: { gte: range.previous.from, lt: range.previous.to } }),
    sum({ chargedAt: { gte: new Date(now.getTime() - 30 * DAY), lte: now } }),
    // Conversión por persona: quien tiene tres sucursales cuenta una vez.
    db.user.findMany({
      where: { isTest: false, createdAt: inRange, memberships: { some: { role: "OWNER" } } },
      select: { memberships: { where: { role: "OWNER" }, select: { business: { select: { _count: { select: { subscriptions: { where: { lastChargedAt: { not: null } } } } } } } } } },
    }),
    db.business.count({ where: { ...realBusiness, onboardingCompleted: true } }),
    db.business.count({ where: { NOT: realBusiness, onboardingCompleted: true } }),
  ])
  const tagged = businesses.map((b) => {
    const isTest = b.members[0]?.user.isTest ?? false
    return { ...b, isTest, ownerId: b.members[0]?.userId ?? null, kind: customerKind({ ...b, isTest }, now) }
  })
  const real = tagged.filter((b) => !b.isTest)
  const metrics = saasMetrics(real.flatMap((b) => b.subscriptions.map((s) => ({ ...s, businessId: b.id }))), now)
  const kinds = Object.fromEntries(CUSTOMER_KIND_KEYS.map((k) => [k, tagged.filter((b) => b.kind === k).length])) as Record<CustomerKind, number>
  // Los que nunca tuvieron plan ni suscripción no vienen en la lista: son el resto.
  kinds.FREE += Math.max(0, realTotal - real.length)
  kinds.TEST = testTotal
  const converted = people.filter((p) => p.memberships.some((m) => m.business._count.subscriptions > 0)).length
  const live = real.flatMap((b) => b.subscriptions.filter((s) => s.status === "authorized" && s.lastChargedAt && s.currency === "CLP"))
  return {
    ...metrics,
    kinds,
    collected,
    previous,
    last30,
    /** Por qué lo cobrado en 30 días no es igual al ingreso mensual. */
    gap: {
      discount: live.filter((s) => now.getTime() - s.lastChargedAt!.getTime() <= 30 * DAY).reduce((n, s) => n + Math.max(0, (s.fullAmount ?? s.amount) - s.amount), 0),
      notCharged: live.filter((s) => now.getTime() - s.lastChargedAt!.getTime() > 30 * DAY).reduce((n, s) => n + (s.fullAmount ?? s.amount), 0),
      unrecorded: live.filter((s) => now.getTime() - s.lastChargedAt!.getTime() <= 30 * DAY && !s.payments.some((p) => Math.abs(p.chargedAt.getTime() - s.lastChargedAt!.getTime()) <= 20 * DAY)).reduce((n, s) => n + s.amount, 0),
    },
    conversion: { people: people.length, converted, rate: people.length ? converted / people.length : null },
    issues: reconcile(real, now),
  }
})

export type Income = Awaited<ReturnType<typeof getIncome>>

/** Suscripciones por páginas. Las que nunca se pagaron y se cancelaron solo estorban. */
export async function listSubscriptions(page: number) {
  const where: Prisma.SubscriptionWhereInput = { OR: [{ lastChargedAt: { not: null } }, { status: { not: "cancelled" } }] }
  const [total, rows] = await Promise.all([
    db.subscription.count({ where }),
    db.subscription.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * INCOME_PAGE_SIZE,
      take: INCOME_PAGE_SIZE,
      include: { business: { select: { name: true, members: { where: { role: "OWNER" }, select: { userId: true, user: { select: { isTest: true } } }, take: 1 } } } },
    }),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / INCOME_PAGE_SIZE)) }
}

export async function listPayments(range: Pick<AdminRange, "from" | "to">, page: number) {
  const where: Prisma.SubscriptionPaymentWhereInput = { chargedAt: { gte: range.from, lt: range.to } }
  const [total, rows] = await Promise.all([
    db.subscriptionPayment.count({ where }),
    db.subscriptionPayment.findMany({
      where,
      orderBy: [{ chargedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * INCOME_PAGE_SIZE,
      take: INCOME_PAGE_SIZE,
      include: { business: { select: { name: true, members: { where: { role: "OWNER" }, select: { user: { select: { isTest: true } } }, take: 1 } } } },
    }),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / INCOME_PAGE_SIZE)) }
}
