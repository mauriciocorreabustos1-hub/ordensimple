import "server-only"
import { db } from "@/lib/db"
import { cancelPreapproval, setPreapprovalAmount } from "@/lib/mercadopago"
import { chargeKey, commissionFor, normalizeSellerCode, SELLER_CODE_RE } from "@/lib/sellers"
import { recordError } from "@/server/error-log"

const DAY = 86_400_000

export async function getSellerProgram() {
  return (
    (await db.sellerProgram.findUnique({ where: { id: "default" } })) ??
    (await db.sellerProgram.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} }))
  )
}

export async function findActiveSeller(code: string | null | undefined) {
  const c = code ? normalizeSellerCode(code) : ""
  if (!SELLER_CODE_RE.test(c)) return null
  return db.seller.findFirst({ where: { code: c, active: true }, select: { id: true, name: true, code: true, email: true } })
}

/**
 * Deja al negocio ligado a un vendedor. Solo si todavía no tiene uno, nunca pagó un plan (la comisión es por
 * clientes nuevos) y el vendedor no es miembro del negocio (nadie gana comisión por su propio negocio).
 */
export async function assignSeller(businessId: string, code: string | null | undefined): Promise<{ ok: true; name: string } | { ok: false; reason: string }> {
  const seller = await findActiveSeller(code)
  if (!seller) return { ok: false, reason: "Ese código de vendedor no existe o ya no está activo." }
  const business = await db.business.findUnique({
    where: { id: businessId },
    select: { sellerId: true, members: { select: { user: { select: { email: true } } } }, subscriptions: { where: { lastChargedAt: { not: null } }, select: { id: true }, take: 1 } },
  })
  if (!business) return { ok: false, reason: "Negocio no encontrado." }
  if (business.sellerId) return { ok: false, reason: "Tu negocio ya tiene un vendedor asignado." }
  if (business.subscriptions.length) return { ok: false, reason: "El código de vendedor es para quienes todavía no han pagado un plan." }
  if (business.members.some((m) => m.user.email.toLowerCase() === seller.email.toLowerCase())) {
    return { ok: false, reason: "No puedes usar tu propio código de vendedor." }
  }
  const r = await db.business.updateMany({ where: { id: businessId, sellerId: null }, data: { sellerId: seller.id, sellerAssignedAt: new Date() } })
  return r.count ? { ok: true, name: seller.name } : { ok: false, reason: "Tu negocio ya tiene un vendedor asignado." }
}

/** ¿Al contratar, el primer mes va con el descuento del vendedor? Solo si tiene vendedor y nunca se le ha cobrado. */
export async function sellerFirstMonthDiscount(businessId: string) {
  const business = await db.business.findUnique({
    where: { id: businessId },
    select: { sellerId: true, seller: { select: { active: true, name: true } }, subscriptions: { where: { lastChargedAt: { not: null } }, select: { id: true }, take: 1 } },
  })
  if (!business?.sellerId || business.subscriptions.length) return null
  const program = await getSellerProgram()
  return program.firstMonthDiscount > 0 ? { percent: program.firstMonthDiscount, sellerName: business.seller?.name ?? "" } : null
}

/**
 * Se llama cuando se detecta un cobro nuevo de una suscripción. Registra la comisión del vendedor (una sola vez por
 * cobro) y, si era el primer mes con descuento, sube la suscripción al precio normal en Mercado Pago.
 */
export async function onSubscriptionCharge(subscriptionId: string, chargedAt: Date) {
  const sub = await db.subscription.findUnique({
    where: { id: subscriptionId },
    select: {
      id: true,
      externalId: true,
      businessId: true,
      plan: true,
      amount: true,
      currency: true,
      fullAmount: true,
      payerEmail: true,
      business: { select: { discountFirstMonthOnly: true, sellerId: true, seller: { select: { email: true } }, members: { select: { user: { select: { email: true } } } } } },
    },
  })
  if (!sub) return
  // El descuento de temporada era solo para el primer cobro: ya se usó, se borra antes que nada (aunque falle la comisión) para que no vuelva a aplicarse.
  if (sub.business.discountFirstMonthOnly) {
    await db.business.update({ where: { id: sub.businessId }, data: { discountPercent: null, discountCode: null, discountFirstMonthOnly: false } })
  }
  const sellerId = sub.business.sellerId
  if (sellerId) {
    const program = await getSellerProgram()
    const [previous, sameCharge] = await Promise.all([
      db.sellerCommission.count({ where: { businessId: sub.businessId, status: { not: "VOID" } } }),
      // El mismo cobro puede llegar con horas distintas (aviso y resumen de Mercado Pago): uno por suscripción cada 20 días.
      db.sellerCommission.count({ where: { subscriptionId: sub.id, chargedAt: { gt: new Date(chargedAt.getTime() - 20 * DAY), lt: new Date(chargedAt.getTime() + 20 * DAY) } } }),
    ])
    // Si el que paga o un miembro del negocio es el propio vendedor, la comisión queda anulada para revisarla.
    const sellerEmail = sub.business.seller?.email.toLowerCase() ?? ""
    const selfDealing =
      Boolean(sellerEmail) && (sub.payerEmail.toLowerCase() === sellerEmail || sub.business.members.some((m) => m.user.email.toLowerCase() === sellerEmail))
    if (previous < program.commissionPayments && !sameCharge) {
      await db.sellerCommission
        .create({
          data: {
            sellerId,
            businessId: sub.businessId,
            subscriptionId: sub.id,
            chargeKey: chargeKey(sub.id, chargedAt),
            plan: sub.plan,
            paidAmount: sub.amount,
            percent: program.commissionPercent,
            amount: commissionFor(sub.amount, program.commissionPercent),
            chargedAt,
            availableAt: new Date(chargedAt.getTime() + program.holdDays * DAY),
            ...(selfDealing ? { status: "VOID" as const, note: "Revisar: el pago lo hizo el propio vendedor o es miembro del negocio" } : {}),
          },
        })
        .catch((e: unknown) => {
          // Mismo cobro ya registrado (llega por el aviso y por la sincronización): se ignora.
          if (!(e instanceof Error && /Unique constraint|P2002/.test(e.message))) throw e
        })
    }
  }
  if (sub.fullAmount && sub.fullAmount > sub.amount) {
    await raiseToFullAmount(sub.id)
    // El descuento del primer mes es uno por negocio: se cancelan otros pagos pendientes con descuento que quedaron abiertos.
    const others = await db.subscription.findMany({ where: { businessId: sub.businessId, id: { not: sub.id }, status: "pending", fullAmount: { not: null } }, select: { id: true, externalId: true } })
    for (const o of others) {
      await cancelPreapproval(o.externalId)
        .then(() => db.subscription.update({ where: { id: o.id }, data: { status: "cancelled", checkoutUrl: null } }))
        .catch((e) => console.error("[vendedores] no se pudo cancelar un pago pendiente con descuento", e))
    }
  }
}

/** Primer mes cobrado con descuento: sube el monto mensual al precio normal. Si Mercado Pago falla, se reintenta cada día. */
export async function raiseToFullAmount(subscriptionId: string) {
  const sub = await db.subscription.findUnique({ where: { id: subscriptionId }, select: { id: true, externalId: true, amount: true, fullAmount: true, currency: true, status: true } })
  if (!sub?.fullAmount || sub.fullAmount <= sub.amount || sub.status === "cancelled") return false
  try {
    await setPreapprovalAmount(sub.externalId, sub.fullAmount, sub.currency)
    await db.subscription.update({ where: { id: sub.id }, data: { amount: sub.fullAmount, fullAmount: null } })
    return true
  } catch (error) {
    await recordError({
      source: "servidor",
      message: `No se pudo subir al precio normal la suscripción ${sub.externalId} después del primer mes con descuento: ${error instanceof Error ? error.message : String(error)}`,
      path: "/vendedores",
    }).catch(() => {})
    return false
  }
}

/** Tarea diaria: reintenta subir al precio normal las suscripciones que ya pagaron su primer mes con descuento. */
export async function retryFullAmounts() {
  const due = await db.subscription.findMany({ where: { fullAmount: { not: null }, lastChargedAt: { not: null }, status: { in: ["authorized", "paused"] } }, select: { id: true } })
  let raised = 0
  for (const s of due) if (await raiseToFullAmount(s.id)) raised++
  return { pending: due.length, raised }
}
