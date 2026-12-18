import type { Plan } from "@/generated/prisma/enums"
import { effectivePlan } from "@/lib/plans"

// Qué es cada negocio para las cuentas: quién paga de verdad, quién tiene el plan regalado y quién es de prueba.

export const CUSTOMER_KINDS = {
  PAYING: { label: "Paga", plural: "Pagan cada mes", hint: "Suscripción activa con al menos un cobro." },
  ENDING: { label: "Dejó de pagar", plural: "Dejaron de pagar, con plan vigente", hint: "Pagaron, su suscripción está cancelada o pausada y el plan sigue hasta su fecha." },
  LICENSE: { label: "Pro permanente", plural: "Pro permanente", hint: "Canjearon un código de un solo pago. No suman al ingreso mensual." },
  GIFT: { label: "Plan regalado", plural: "Plan regalado", hint: "Días gratis, invitaciones o un plan que diste tú." },
  FREE: { label: "Gratis", plural: "Plan Gratis", hint: "Incluye los planes ya vencidos." },
  TEST: { label: "Prueba", plural: "Cuentas de prueba", hint: "Marcadas por el equipo. Quedan fuera de todas las métricas." },
} as const
export type CustomerKind = keyof typeof CUSTOMER_KINDS
export const CUSTOMER_KIND_KEYS = Object.keys(CUSTOMER_KINDS) as CustomerKind[]

export type KindInput = {
  isTest: boolean
  plan: Plan
  planExpiresAt: Date | null
  licenseCodeId: string | null
  subscriptions: { status: string; lastChargedAt: Date | null }[]
}

export function customerKind(b: KindInput, now = new Date()): CustomerKind {
  if (b.isTest) return "TEST"
  const charged = b.subscriptions.filter((s) => s.lastChargedAt)
  if (charged.some((s) => s.status === "authorized")) return "PAYING"
  if (effectivePlan(b, now) === "FREE") return "FREE"
  if (b.licenseCodeId) return "LICENSE"
  return charged.length ? "ENDING" : "GIFT"
}
