import type { Metadata } from "next"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { AdminView, Block, Empty, pageParam, Pager } from "@/components/admin/admin-view"
import { AccountSheet, PaymentList, SubscriptionList } from "@/components/admin/control-panels"
import { RefreshSubscription } from "@/components/admin/refresh-subscription"
import { trend } from "@/lib/admin-goals"
import { ADMIN_TZ, adminRange } from "@/lib/admin-range"
import { formatMoney, formatNumber, formatPercent } from "@/lib/currency"
import { CUSTOMER_KIND_KEYS, CUSTOMER_KINDS } from "@/lib/customer-kind"
import { formatDate } from "@/lib/dates"
import { RECONCILE_KINDS } from "@/lib/reconcile"
import { cn } from "@/lib/utils"
import { requireAdmin } from "@/server/admin"
import { getActivationFunnel } from "@/server/queries/growth"
import { withRange } from "@/server/queries/kpis"
import { getIncome, listPayments, listSubscriptions } from "@/server/queries/income"

export const metadata: Metadata = { title: "Ingresos" }

const clp = (n: number) => formatMoney(n, "CLP")
const some = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`

export default async function IncomePage({ searchParams }: PageProps<"/admin/ingresos">) {
  await requireAdmin()
  const params = await searchParams
  const range = adminRange(params)
  const subsPage = pageParam(params.paginaSuscripciones)
  const paysPage = pageParam(params.paginaCobros)
  const [d, subs, payments, funnel] = await Promise.all([getIncome(range), listSubscriptions(subsPage), listPayments(range, paysPage), getActivationFunnel(range.from, range.to)])
  const { cuenta: arrived, pago: converted } = funnel.of
  const rest = d.last30.amount - (d.mrr - d.gap.discount - d.gap.notCharged - d.gap.unrecorded)
  const bridge: { label: string; amount: number; total?: boolean }[] = [
    { label: "Ingreso mensual esperado", amount: d.mrr, total: true },
    { label: "Descuentos del primer mes", amount: -d.gap.discount },
    { label: "Activas sin cobro en 30 días", amount: -d.gap.notCharged },
    { label: "Cobros sin anotar en el historial", amount: -d.gap.unrecorded },
    { label: "Bajas, cambios de plan y otros", amount: rest },
    { label: "Cobrado en 30 días", amount: d.last30.amount, total: true },
  ]
  return (
    <AdminView id="ingresos" range={range}>
      <Block title="En el período" description={`Lo que pasó ${range.label}.`}>
        <AccountSheet
          rows={[
            { label: "Cobrado", href: "#pagos", value: clp(d.collected.amount), change: trend(d.collected.amount, d.previous.amount, true), strong: true, note: `${some(d.collected.count, "cobro", "cobros")} de Mercado Pago. En los ${formatNumber(range.days)} días anteriores: ${clp(d.previous.amount)}.` },
            {
              label: "Conversión a pago",
              href: withRange("/admin/usuarios?registro=periodo&paso=pago", range),
              value: arrived ? formatPercent(converted / arrived, 1) : "Sin datos",
              note: `De ${some(arrived, "persona que llegó", "personas que llegaron")} en el período, ${some(converted, "ya pagó", "ya pagaron")} su plan.`,
            },
          ]}
        />
      </Block>

      <Block title="Hoy">
        <AccountSheet
          rows={[
            { label: "Ingreso mensual (MRR)", href: "/admin/clientes?tipo=PAYING", value: clp(d.mrr), strong: true, note: `${some(d.paying, "negocio paga", "negocios pagan")} su plan, ${clp(d.arpa)} en promedio.` },
            { label: "Ingreso anual (ARR)", value: clp(d.arr), note: "El ingreso mensual por 12, si nadie entra ni se va." },
            {
              label: "Bajas en 30 días (churn)",
              href: "/admin/clientes?tipo=ENDING",
              value: d.churn === null ? "Sin datos" : formatPercent(d.churn, 1),
              note: d.base ? `De ${some(d.base, "negocio que pagaba", "negocios que pagaban")} hace 30 días, ${some(Math.round((d.churn ?? 0) * d.base), "dejó", "dejaron")} de pagar.${d.lost > Math.round((d.churn ?? 0) * d.base) ? ` Contando también a los que partieron después, ${formatNumber(d.lost)} en total.` : ""}` : "Aún no había negocios pagando hace 30 días.",
            },
          ]}
        />
      </Block>

      <Block title="Quién paga y quién no" description="Solo quienes pagan suman al ingreso mensual. Los demás tienen el plan, pero no traen plata cada mes.">
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {CUSTOMER_KIND_KEYS.map((k) => (
            <li key={k}>
              <Link
                href={`/admin/clientes?tipo=${k}`}
                prefetch={false}
                className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-baseline gap-x-4 px-4 py-2.5 hover:bg-muted/50 sm:grid-cols-[2.5rem_16rem_minmax(0,1fr)]"
              >
                <span className="tabular text-right font-display text-lg font-semibold">{formatNumber(d.kinds[k])}</span>
                <span className="font-medium">{CUSTOMER_KINDS[k].plural}</span>
                <span className="text-muted-foreground max-sm:col-start-2">{CUSTOMER_KINDS[k].hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Block>

      <Block
        id="conciliacion"
        title="¿Calzan las cuentas?"
        description="Del ingreso mensual esperado a lo que de verdad entró en los últimos 30 días, y los casos donde la suscripción, los cobros y el plan no coinciden."
      >
        <dl className="max-w-xl rounded-xl border bg-card px-4 py-3 text-sm">
          {bridge
            .filter((x) => x.total || x.amount)
            .map((x) => (
              <div key={x.label} className={cn("flex items-baseline justify-between gap-4 py-1 last:mt-1 last:border-t last:border-dashed last:pt-2", x.total ? "font-semibold" : "text-muted-foreground")}>
                <dt>{x.label}</dt>
                <dd className="tabular">{clp(x.amount)}</dd>
              </div>
            ))}
        </dl>
        {d.issues.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {d.issues.slice(0, 50).map((x) => (
              <li key={`${x.kind}-${x.subscriptionId}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{RECONCILE_KINDS[x.kind]}</p>
                  <p className="text-xs text-muted-foreground">
                    {x.ownerId ? (
                      <Link href={`/admin/usuarios/${x.ownerId}?negocio=${x.businessId}`} prefetch={false} className="text-foreground hover:underline">
                        {x.name}
                      </Link>
                    ) : (
                      x.name
                    )}
                    , {clp(x.amount)}
                    {x.at ? `, cobro del ${formatDate(x.at, ADMIN_TZ, { day: "numeric", month: "short", year: "numeric" })}` : ""}
                  </p>
                </div>
                <RefreshSubscription id={x.subscriptionId} name={x.name} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
            Todo calza: cada suscripción activa tiene su cobro, su plan y su monto.
          </p>
        )}
      </Block>

      <Block id="suscripciones" title="Suscripciones" description="Todas, sin importar el período. Al actualizar una se vuelve a consultar a Mercado Pago.">
        {subs.rows.length ? <SubscriptionList rows={subs.rows} /> : <Empty>Todavía no hay suscripciones.</Empty>}
        <Pager path="/admin/ingresos" params={params} name="paginaSuscripciones" page={subsPage} pages={subs.pages} total={subs.total} hash="#suscripciones" />
      </Block>

      <Block id="pagos" title="Cobros del período">
        {payments.rows.length ? <PaymentList rows={payments.rows} /> : <Empty>No hay cobros en este período.</Empty>}
        <Pager path="/admin/ingresos" params={params} name="paginaCobros" page={paysPage} pages={payments.pages} total={payments.total} hash="#pagos" />
      </Block>
    </AdminView>
  )
}
