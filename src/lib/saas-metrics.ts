// Métricas de las suscripciones pagadas. Solo cuentan cobros reales: los planes regalados no suman.

export type SubRow = {
  businessId: string
  status: string
  amount: number
  /** Primer mes con descuento: monto normal al que sube después. */
  fullAmount: number | null
  currency: string
  createdAt: Date
  lastChargedAt: Date | null
  cancelledAt: Date | null
}

const DAY = 86_400_000
/** Un cobro mensual con esta demora ya no es normal: hay que mirarlo. */
export const LATE_DAYS = 35

export function saasMetrics(subs: SubRow[], now: Date, windowDays = 30) {
  const clp = subs.filter((s) => s.currency === "CLP")
  const paid = clp.filter((s) => s.lastChargedAt)
  const live = paid.filter((s) => s.status === "authorized")
  const paying = new Set(live.map((s) => s.businessId))
  const mrr = live.reduce((sum, s) => sum + (s.fullAmount ?? s.amount), 0)
  const since = now.getTime() - windowDays * DAY

  // Baja: pagaba, canceló en el período y el negocio no tiene otra suscripción viva (cambiar de plan no es irse).
  const lost = new Set(paid.filter((s) => s.status === "cancelled" && s.cancelledAt && s.cancelledAt.getTime() >= since && s.cancelledAt <= now && !paying.has(s.businessId)).map((s) => s.businessId))
  // Quiénes pagaban al empezar el período: los de hoy que ya estaban, más los que se fueron y ya estaban.
  const before = new Set(paid.filter((s) => s.createdAt.getTime() < since && (paying.has(s.businessId) || lost.has(s.businessId))).map((s) => s.businessId))
  const lostFromStart = [...lost].filter((id) => before.has(id)).length

  return {
    mrr,
    arr: mrr * 12,
    paying: paying.size,
    arpa: paying.size ? Math.round(mrr / paying.size) : 0,
    lost: lost.size,
    /** null: nadie pagaba al empezar el período, no hay tasa que calcular. */
    churn: before.size ? lostFromStart / before.size : null,
    base: before.size,
    waitingFirstCharge: clp.filter((s) => s.status === "authorized" && !s.lastChargedAt).length,
    late: live.filter((s) => now.getTime() - s.lastChargedAt!.getTime() > LATE_DAYS * DAY).length,
  }
}

export type SaasMetrics = ReturnType<typeof saasMetrics>
