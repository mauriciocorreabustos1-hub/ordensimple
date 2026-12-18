import type { Metadata } from "next"
import { Crown, Gift, Link2, TicketPercent } from "lucide-react"
import { AdminView } from "@/components/admin/admin-view"
import { CouponManager, type CouponRow } from "@/components/admin/coupon-manager"
import { ExpiredPlans, type ExpiredRow } from "@/components/admin/expired-plans"
import { ReferralSettings } from "@/components/admin/referral-settings"
import { SpecialLinks, type SpecialLinkRow } from "@/components/admin/special-links"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ago } from "@/lib/activity-format"
import { ADMIN_TZ } from "@/lib/admin-range"
import { getAppUrl } from "@/lib/app-url"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { maskEmail } from "@/lib/mask"
import { couponSummary, PLANS } from "@/lib/plans"
import { requireAdmin } from "@/server/admin"
import { listCoupons } from "@/server/queries/admin"
import { EXPIRED_COOLDOWN_DAYS, listExpiredPlans } from "@/server/queries/expired-plans"
import { getReferralAdmin, getSpecialLinksAdmin } from "@/server/referrals"

export const metadata: Metadata = { title: "Planes y descuentos" }

const clp = (n: number) => formatMoney(n, "CLP")
const longDate = (d: Date) => formatDate(d, ADMIN_TZ, { day: "numeric", month: "long", year: "numeric" })

export default async function PlansPage({ searchParams }: PageProps<"/admin/planes">) {
  await requireAdmin()
  const params = await searchParams
  // Desde "Qué revisar": abre el correo a los planes vencidos (recordatorio u oferta) con todos los elegibles marcados.
  const expiredOpen = params.vencidos === "aviso" || params.vencidos === "oferta" ? params.vencidos : null
  const [coupons, expired, referrals, specialLinks] = await Promise.all([listCoupons(), listExpiredPlans(), getReferralAdmin(), getSpecialLinksAdmin()])
  const now = new Date()
  const couponRows: CouponRow[] = coupons.map((cp) => ({
    id: cp.id,
    code: cp.code,
    summary: couponSummary(cp),
    maxRedemptions: cp.maxRedemptions,
    uses: cp._count.redemptions,
    paidLabel: cp.paid ? clp(cp.paid) : null,
    expiresLabel: cp.expiresAt ? longDate(cp.expiresAt) : null,
    expired: Boolean(cp.expiresAt && cp.expiresAt <= now),
    active: cp.active,
    note: cp.note,
  }))
  const specialRows: SpecialLinkRow[] = specialLinks.map((l) => ({
    id: l.id,
    name: l.name,
    code: l.code,
    url: `${getAppUrl()}/amigo/${l.code}`,
    gift: `${l.days} días gratis del plan ${PLANS[l.plan].name}`,
    expiresLabel: l.expiresAt ? longDate(l.expiresAt) : null,
    expired: Boolean(l.expiresAt && l.expiresAt <= now),
    maxUses: l.maxUses,
    active: l.active,
    signups: l.signups,
    businesses: l.businesses,
    paying: l.paying,
  }))
  const expiredRows: ExpiredRow[] = expired.map((e) => {
    const days = Math.floor((now.getTime() - e.expiredAt.getTime()) / 86_400_000)
    const saleDays = e.lastSaleAt ? (now.getTime() - e.lastSaleAt.getTime()) / 86_400_000 : null
    return {
      id: e.id,
      name: e.name,
      planName: PLANS[e.plan].name,
      expiredLabel: longDate(e.expiredAt),
      expiredAgo: ago(e.expiredAt, now),
      expiredDays: days,
      owner: e.owner ? { id: e.owner.id, name: e.owner.name, email: maskEmail(e.owner.email), optIn: e.owner.marketingOptIn } : null,
      activity: e.lastSaleAt ? `Última venta ${ago(e.lastSaleAt, now)}` : e.sales ? "Sin ventas recientes" : "Nunca registró ventas",
      active: saleDays !== null && saleDays <= 14,
      lastNotice: e.lastNotice ? { label: ago(e.lastNotice.at, now), kind: e.lastNotice.kind, coupon: e.lastNotice.coupon } : null,
      cooling: Boolean(e.lastNotice && now.getTime() - e.lastNotice.at.getTime() < EXPIRED_COOLDOWN_DAYS * 86_400_000),
    }
  })
  const activeCoupons = coupons.filter((cp) => cp.active && !(cp.expiresAt && cp.expiresAt <= now)).map((cp) => ({ code: cp.code, summary: couponSummary(cp) }))

  return (
    <AdminView id="planes">
      <div className="space-y-12">
        <div id="vencidos" className="scroll-mt-24 space-y-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Crown className="size-5 text-warning" />
              Planes vencidos
              {expiredRows.length ? <span className="font-normal text-muted-foreground">({formatNumber(expiredRows.length)})</span> : null}
            </h2>
            <p className="text-sm text-muted-foreground">
              Negocios que tuvieron Pro o Empresa y ya no. Recuérdales, ofréceles un código de descuento o regálales unos días.
            </p>
          </div>
          <ExpiredPlans key={expiredOpen ?? "lista"} rows={expiredRows} coupons={activeCoupons} autoOpen={expiredOpen} />
        </div>
        <div id="codigos" className="scroll-mt-24 space-y-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <TicketPercent className="size-5 text-muted-foreground" />
              Códigos de descuento
            </h2>
            <p className="text-sm text-muted-foreground">
              Los clientes los canjean en Configuración, sección Tu plan. Los de días gratis activan el plan de inmediato; los de porcentaje
              quedan guardados para cuando empieces a cobrar.
            </p>
          </div>
          <CouponManager coupons={couponRows} />
        </div>
        <div id="invita" className="scroll-mt-24 space-y-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Gift className="size-5 text-muted-foreground" />
              Invita a un amigo
            </h2>
            <p className="text-sm text-muted-foreground">
              Cada negocio tiene su enlace en “Invita y gana”. Los días se dan solos: al invitado cuando crea su negocio, y a quien
              invitó según la regla que elijas (se revisa una vez al día).
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader>
                <CardTitle>Reglas</CardTitle>
              </CardHeader>
              <CardContent>
                <ReferralSettings
                  initial={{
                    enabled: referrals.program.enabled,
                    plan: referrals.program.plan === "BUSINESS" ? "BUSINESS" : "PRO",
                    invitedDays: referrals.program.invitedDays,
                    referrerDays: referrals.program.referrerDays,
                    referrerTrigger: referrals.program.referrerTrigger as "REGISTRO" | "VENTAS" | "PAGO",
                    minSales: referrals.program.minSales,
                    maxRewards: referrals.program.maxRewards,
                  }}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Resultados</CardTitle>
                <CardDescription>
                  {formatNumber(referrals.total)} {referrals.total === 1 ? "negocio llegó invitado" : "negocios llegaron invitados"},{" "}
                  {formatNumber(referrals.rewarded)} {referrals.rewarded === 1 ? "recompensa entregada" : "recompensas entregadas"}, {formatNumber(referrals.pending)} pendientes y{" "}
                  {formatNumber(referrals.days)} días regalados en total
                </CardDescription>
              </CardHeader>
              <CardContent>
                {referrals.recent.length ? (
                  <ul className="divide-y text-sm">
                    {referrals.recent.map((r) => (
                      <li key={r.id} className="space-y-0.5 py-2.5">
                        <p className="min-w-0">
                          <span className="font-medium break-words">{r.referrer.name}</span>
                          <span className="text-muted-foreground"> invitó a </span>
                          <span className="font-medium break-words">{r.referred.name}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(r.createdAt, ADMIN_TZ)} · invitado: {r.invitedDays} días{r.invitedNote ? ` (${r.invitedNote})` : ""} · quien
                          invitó:{" "}
                          {r.referrerRewardedAt
                            ? `${r.referrerDays ?? 0} días${r.referrerNote ? ` (${r.referrerNote})` : ""}`
                            : `pendiente (${formatNumber(r.referred._count.sales)} ventas)`}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Aún nadie ha llegado invitado.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
        <div id="enlaces" className="scroll-mt-24 space-y-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Link2 className="size-5 text-muted-foreground" />
              Enlaces especiales
            </h2>
            <p className="text-sm text-muted-foreground">
              Enlaces que creas tú para tus anuncios, ferias, volantes o alguien que te recomiende. Quien se registra con uno recibe
              sus días gratis al crear su negocio, y aquí ves cuántos llegaron con cada enlace.
            </p>
          </div>
          <SpecialLinks links={specialRows} baseUrl={getAppUrl()} />
        </div>
      </div>
    </AdminView>
  )
}
