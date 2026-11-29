// Vendedores: reglas puras (sin base de datos) para poder probarlas. Ver src/server/sellers.ts.

/** Cookie del enlace del vendedor (ordensimple.cl/v/<code>): dura 60 días, como la de "Invita a un amigo". */
export const SELLER_COOKIE = "ordensimple-vendedor"
export const SELLER_COOKIE_MAX_AGE = 60 * 86_400

export const SELLER_CODE_RE = /^[a-z0-9][a-z0-9-]{2,29}$/

/** Código a partir del nombre: "María José Soto" → "maria-jose-soto" (sin tildes ni símbolos). */
export function sellerCodeFrom(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "")
}

export const normalizeSellerCode = (raw: string) => raw.trim().toLowerCase().replace(/\s+/g, "-")

/** Comisión de un pago: el porcentaje del monto pagado, redondeado al peso. */
export const commissionFor = (paidAmount: number, percent: number) => Math.round((paidAmount * percent) / 100)

/** Monto del primer mes con el descuento del vendedor (nunca menos de $1). */
export const firstMonthAmount = (amount: number, discountPercent: number) =>
  discountPercent > 0 ? Math.max(1, Math.round((amount * (100 - discountPercent)) / 100)) : amount

export type CommissionState = "PENDING" | "AVAILABLE" | "PAID" | "VOID"

/** Una comisión pendiente se puede pagar cuando pasa el tiempo de espera (por reembolsos o contracargos). */
export function commissionState(c: { status: "PENDING" | "PAID" | "VOID"; availableAt: Date }, now = new Date()): CommissionState {
  if (c.status !== "PENDING") return c.status
  return c.availableAt <= now ? "AVAILABLE" : "PENDING"
}

export const COMMISSION_STATE_LABEL: Record<CommissionState, string> = {
  PENDING: "En espera",
  AVAILABLE: "Por pagar",
  PAID: "Pagada",
  VOID: "Anulada",
}

/** Llave de un cobro: la misma suscripción y el mismo día no generan dos comisiones. */
export const chargeKey = (subscriptionId: string, chargedAt: Date) => `${subscriptionId}:${chargedAt.toISOString().slice(0, 10)}`
