import type { Metadata } from "next"
import { MailCheck } from "lucide-react"
import { AdminView, Block, Empty, pageParam, Pager } from "@/components/admin/admin-view"
import { CampaignComposer } from "@/components/admin/campaign-composer"
import { CampaignResults } from "@/components/admin/campaign-results"
import { DirectEmailComposer } from "@/components/admin/direct-email-composer"
import { VerifyLinksButton } from "@/components/admin/verify-links-button"
import { DateRangeFilter } from "@/components/app/date-range-filter"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ADMIN_TZ, adminRange } from "@/lib/admin-range"
import { getAppUrl } from "@/lib/app-url"
import { formatNumber } from "@/lib/currency"
import { db } from "@/lib/db"
import { maskEmail } from "@/lib/mask"
import { couponSummary } from "@/lib/plans"
import { requireAdmin } from "@/server/admin"
import { listCoupons } from "@/server/queries/admin"
import { CONVERSION_DAYS, listCampaignStats } from "@/server/queries/campaign-stats"
import { AUDIENCES, getAudienceCounts, type Audience } from "@/server/queries/campaigns"
import { countUnverified } from "@/server/verify-reminders"

export const metadata: Metadata = { title: "Correos" }

export default async function EmailsPage({ searchParams }: PageProps<"/admin/correos">) {
  await requireAdmin()
  const params = await searchParams
  const range = adminRange(params, 90)
  const page = pageParam(params.pagina)
  // ?para=<id> deja a esa persona elegida en "Correo a personas específicas".
  const para = typeof params.para === "string" ? params.para.slice(0, 40) : ""
  const [campaigns, audience, coupons, unverified, directTo] = await Promise.all([
    listCampaignStats(range, page),
    getAudienceCounts(),
    listCoupons(),
    countUnverified(),
    para ? db.user.findMany({ where: { id: para }, select: { id: true, name: true, email: true, marketingOptIn: true } }) : Promise.resolve([]),
  ])
  const now = new Date()
  return (
    <AdminView id="correos">
      <div className="space-y-12">
        <Block
          id="resultados"
          title="Resultados de los envíos"
          description={`Clics en el botón y lo que hizo cada persona en los ${CONVERSION_DAYS} días siguientes. Que alguien pague después del correo no prueba que fue por el correo, pero permite comparar un envío con otro.`}
        >
          <DateRangeFilter desde={range.desde} hasta={range.hasta} timezone={ADMIN_TZ} lastDays={[7, 30, 90]} />
          {campaigns.rows.length ? <CampaignResults rows={campaigns.rows} tracksDelivery={Boolean(process.env.RESEND_WEBHOOK_SECRET)} /> : <Empty>No hay envíos en este período.</Empty>}
          <Pager path="/admin/correos" params={params} page={page} pages={campaigns.pages} total={campaigns.total} />
        </Block>
        <Block
          id="promociones"
          title="Enviar una promoción"
          description={`${formatNumber(audience.counts.ALL)} de ${formatNumber(audience.totalUsers)} usuarios aceptaron recibir ofertas y tienen un correo que funciona. Envíate siempre una prueba antes de mandarlo a todos.`}
        >
          <CampaignComposer
            appUrl={getAppUrl()}
            rubros={audience.rubros}
            audiences={(Object.keys(AUDIENCES) as Audience[]).map((key) => ({
              value: key,
              label: AUDIENCES[key],
              count: audience.counts[key],
            }))}
            coupons={coupons.filter((cp) => cp.active && !(cp.expiresAt && cp.expiresAt <= now)).map((cp) => ({ code: cp.code, summary: couponSummary(cp) }))}
          />
        </Block>
        <Block id="correo-directo" title="Correo a personas específicas" description="Para responderle a alguien, avisarle algo de su cuenta o enviarle una oferta solo a algunos.">
          <DirectEmailComposer key={para || "nadie"} appUrl={getAppUrl()} initial={directTo.map((u) => ({ ...u, email: maskEmail(u.email) }))} />
        </Block>
        <Card id="confirmar-correos" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MailCheck className="size-4 text-primary" />
              Confirmación de correos
            </CardTitle>
            <CardDescription>
              Confirmar el correo sirve para recuperar la cuenta si olvidan la contraseña. Los avisos y promociones les llegan igual. Las
              cuentas nuevas reciben el enlace al registrarse; aquí se lo mandas a las que ya existían.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-lg bg-muted/50 px-4 py-2">
                <p className="tabular text-xl font-semibold">{formatNumber(unverified.total)}</p>
                <p className="text-xs text-muted-foreground">sin confirmar</p>
              </div>
              <div className="rounded-lg bg-muted/50 px-4 py-2">
                <p className="tabular text-xl font-semibold">{formatNumber(unverified.pending)}</p>
                <p className="text-xs text-muted-foreground">sin enlace enviado</p>
              </div>
            </div>
            <div className="space-y-1 text-right">
              <VerifyLinksButton pending={unverified.pending} />
              <p className="text-xs text-muted-foreground">Máximo 80 por vez, para no pasar tu límite diario de correos.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminView>
  )
}
