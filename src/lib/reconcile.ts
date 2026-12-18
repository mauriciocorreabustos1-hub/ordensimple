import type { Plan } from "@/generated/prisma/enums"
import { LATE_DAYS } from "@/lib/saas-metrics"
import { effectivePlan, PLAN_RANK } from "@/lib/plans"

// Cruza suscripciones, cobros anotados y plan de cada negocio: si algo no calza, hay plata o un plan mal puesto.

const DAY = 86_400_000

export type ReconcileSub = {
  id: string
  plan: Plan
  status: string
  amount: number
  fullAmount: number | null
  currency: string
  lastChargedAt: Date | null
  cancelledAt: Date | null
  payments: { amount: number; chargedAt: Date }[]
}
export type ReconcileBusiness = { id: string; name: string; ownerId: string | null; plan: Plan; planExpiresAt: Date | null; subscriptions: ReconcileSub[] }

export const RECONCILE_KINDS = {
  doble: "Dos suscripciones activas a la vez",
  sin_plan: "Paga, pero no tiene su plan activo",
  atrasado: "Suscripción activa sin cobro reciente",
  despues_de_baja: "Hay un cobro después de la cancelación",
  monto: "El último cobro no coincide con el precio",
  sin_registro: "Cobro sin anotar en el historial",
} as const
export type ReconcileKind = keyof typeof RECONCILE_KINDS
export type ReconcileIssue = { kind: ReconcileKind; businessId: string; name: string; ownerId: string | null; subscriptionId: string; amount: number; at: Date | null }

export function reconcile(businesses: ReconcileBusiness[], now = new Date()) {
  const issues: ReconcileIssue[] = []
  for (const b of businesses) {
    const add = (kind: ReconcileKind, s: ReconcileSub, at: Date | null = s.lastChargedAt, amount = s.amount) =>
      issues.push({ kind, businessId: b.id, name: b.name, ownerId: b.ownerId, subscriptionId: s.id, amount, at })
    const live = b.subscriptions.filter((s) => s.status === "authorized" && s.lastChargedAt)
    if (live.length > 1) add("doble", live[0])
    for (const s of b.subscriptions) {
      if (!s.lastChargedAt) continue
      const last = [...s.payments].sort((x, y) => y.chargedAt.getTime() - x.chargedAt.getTime())[0]
      // El aviso de un cobro puede llegar con horas de diferencia: mismo margen que al anotarlo.
      if (!last || Math.abs(last.chargedAt.getTime() - s.lastChargedAt.getTime()) > 20 * DAY) add("sin_registro", s)
      else if (last.amount !== s.amount && last.amount !== s.fullAmount && !firstDiscounted(s)) add("monto", s, last.chargedAt, last.amount)
      if (s.cancelledAt && last && last.chargedAt.getTime() > s.cancelledAt.getTime() + DAY) add("despues_de_baja", s, last.chargedAt, last.amount)
      if (s.status !== "authorized") continue
      if (now.getTime() - s.lastChargedAt.getTime() > LATE_DAYS * DAY) add("atrasado", s)
      else if (PLAN_RANK[effectivePlan(b, now)] < PLAN_RANK[s.plan]) add("sin_plan", s)
    }
  }
  const order = Object.keys(RECONCILE_KINDS)
  return issues.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

/** Solo un cobro y menor que el precio: es el primer mes con descuento, que después sube al normal. */
const firstDiscounted = (s: ReconcileSub) => s.payments.length === 1 && s.payments[0].amount < s.amount
