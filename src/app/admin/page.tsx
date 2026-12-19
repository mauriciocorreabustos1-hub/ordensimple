import { Suspense } from "react"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { LegacyHash } from "@/components/admin/admin-nav"
import { AdminView } from "@/components/admin/admin-view"
import { GoalsPanel } from "@/components/admin/goals-panel"
import { KpiChart, type ChartKpi } from "@/components/admin/kpi-chart"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { trend } from "@/lib/admin-goals"
import { ADMIN_TZ, adminRange, type AdminRange } from "@/lib/admin-range"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDateTime } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { requireAdmin } from "@/server/admin"
import { getAdminStats } from "@/server/queries/admin"
import { ALERT_GROUPS, getAdminAlerts, type AlertGroup } from "@/server/queries/alerts"
import { getIncome } from "@/server/queries/income"
import { CHART_KPIS, getKpis, getMonthGoals, KPIS, withRange, type Kpi } from "@/server/queries/kpis"

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin()
  const params = await searchParams
  const range = adminRange(params)
  const kpi = CHART_KPIS.find((k) => k === params.ver) ?? "cuentas"
  return (
    <AdminView id="resumen" range={range}>
      <LegacyHash />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:gap-10">
        <Suspense fallback={<Skeleton className="mx-auto h-[34rem] w-full max-w-sm xl:mx-0" />}>
          <Receipt range={range} />
        </Suspense>
        <div className="min-w-0 space-y-8 max-xl:order-first">
          <section className="space-y-3">
            <h2 className="font-semibold">Qué revisar</h2>
            <Suspense fallback={<Skeleton className="h-32 w-full rounded-xl" />}>
              <Alerts range={range} />
            </Suspense>
          </section>
          <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
            <Chart range={range} kpi={kpi} />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-56 w-full rounded-xl" />}>
            <Goals />
          </Suspense>
        </div>
      </div>
    </AdminView>
  )
}

const Chart = async ({ range, kpi }: { range: AdminRange; kpi: ChartKpi }) => <KpiChart data={await getKpis(range)} kpi={kpi} range={range} />
const Goals = async () => <GoalsPanel data={await getMonthGoals()} />

/** El cierre: la foto de hoy arriba y lo que pasó en el período abajo, como una boleta. Cada línea abre su lista. */
async function Receipt({ range }: { range: AdminRange }) {
  const [stats, income, { series }] = await Promise.all([getAdminStats(), getIncome(range), getKpis(range)])
  const customers = (kind: string) => `/admin/clientes?tipo=${kind}`
  const period = (k: Kpi) => <Line key={k} label={KPIS[k].label} value={series[k].total} before={series[k].previous} href={withRange(KPIS[k].href, range)} />
  return (
    <div className="mx-auto w-full max-w-sm drop-shadow-[0_1px_2px_rgb(0_0_0/0.12)] xl:mx-0">
      <div className="receipt-edge bg-[#fbfaf6] px-6 pt-6 pb-10 font-mono text-[13px] leading-6 text-[#13201c]">
        <p className="text-center font-display text-base font-semibold tracking-tight">OrdenSimple</p>
        <p className="text-center text-xs text-[#13201c]/60">Cierre al {formatDateTime(new Date(), ADMIN_TZ)}</p>
        <Rule />
        <Line label="Entraron hoy" value={stats.usedToday} href="/admin/usuarios?actividad=hoy" strong />
        <Line label="En 7 días" value={stats.used7} href="/admin/usuarios?actividad=semana" />
        <Line label="En 30 días" value={stats.used30} href="/admin/usuarios?actividad=mes" />
        <Rule />
        <Line label="Cuentas" value={stats.users} href="/admin/usuarios" strong />
        <Line label="Negocios creados" value={stats.businesses} href="/admin/clientes" />
        <Line label="Vendieron en 30 días" value={stats.selling} before={stats.sellingBefore} href={withRange("/admin/clientes?ver=ventas", stats.last30)} />
        <Rule />
        <Line label="Negocios que pagan" value={income.kinds.PAYING} before={income.base} href={customers("PAYING")} strong />
        <Line label="Pro permanente" value={income.kinds.LICENSE} href={customers("LICENSE")} />
        <Line label="Con plan regalado" value={income.kinds.GIFT} href={customers("GIFT")} />
        <Line label="Dejaron de pagar" value={income.kinds.ENDING} href={customers("ENDING")} />
        <Rule />
        <p className="text-center text-xs text-[#13201c]/60">{range.days === 1 ? "En el día elegido" : `En el período de ${formatNumber(range.days)} días`}</p>
        {(["cuentas", "nuevos", "partieron", "ventas", "gastos", "pagan"] as const).map(period)}
        <Link href={withRange(KPIS.cobrado.href, range)} prefetch={false} className="group mt-3 block border-t-2 border-double border-[#13201c]/45 pt-2">
          <span className="flex items-baseline justify-between">
            <span className="font-semibold group-hover:underline">Cobrado</span>
            <span className="tabular font-display text-xl font-semibold">{formatMoney(series.cobrado.total, "CLP")}</span>
          </span>
          <span className="block text-right text-xs">
            <Change value={trend(series.cobrado.total, series.cobrado.previous, true)} />
          </span>
        </Link>
        <p className="mt-4 text-center text-xs leading-5 text-[#13201c]/60">
          A la derecha, el cambio frente {range.days === 1 ? "al día anterior" : `a los ${formatNumber(range.days)} días anteriores`}. Los que pagan y los que vendieron, frente a hace 30 días.
          {stats.tests ? ` No incluye ${formatNumber(stats.tests)} ${stats.tests === 1 ? "cuenta" : "cuentas"} de prueba.` : ""}
        </p>
      </div>
    </div>
  )
}

const DOT: Record<AlertGroup, string> = { urgente: "bg-danger", clientes: "bg-warning", despues: "bg-muted-foreground/40" }

/** Lo que conviene mirar primero, en tres grupos. */
async function Alerts({ range }: { range: AdminRange }) {
  const alerts = await getAdminAlerts(range)
  return (
    <div className="space-y-4">
      {alerts.some((a) => a.group === "urgente") ? null : (
        <p className="flex items-center gap-2 rounded-xl border px-4 py-3 text-sm">
          <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          Nada urgente: sin errores en las últimas 24 horas y Mercado Pago conectado.
        </p>
      )}
      {(Object.keys(ALERT_GROUPS) as AlertGroup[]).map((group) => {
        const rows = alerts.filter((a) => a.group === group)
        if (!rows.length) return null
        return (
          <div key={group} className="space-y-1.5">
            <h3 className="text-sm text-muted-foreground">{ALERT_GROUPS[group]}</h3>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {rows.map((a) => (
                <li key={a.href + a.text} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                  <span className={cn("size-2 shrink-0 rounded-full", DOT[group])} aria-hidden />
                  <Link href={a.href} prefetch={false} className="min-w-0 flex-1 basis-56 hover:underline">
                    <span className="block font-medium">{a.text}</span>
                    {a.hint ? <span className="block text-xs text-muted-foreground">{a.hint}</span> : null}
                  </Link>
                  {a.actions ? (
                    <span className="flex flex-wrap gap-1.5 max-sm:w-full max-sm:pl-5">
                      {a.actions.map((x) => (
                        <Button key={x.href} variant="outline" size="sm" asChild>
                          <Link href={x.href} prefetch={false}>
                            {x.label}
                          </Link>
                        </Button>
                      ))}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

/** La boleta es clara también en modo oscuro: sus colores van fijos. */
const Change = ({ value }: { value: ReturnType<typeof trend> }) => (
  <span className={cn("tabular", value.tone === "up" ? "text-[#00684a]" : value.tone === "down" ? "text-[#a63a12]" : "text-[#13201c]/60")}>{value.label}</span>
)

/** Una línea de la boleta: concepto, puntos, cifra y cuánto cambió. */
function Line({ label, value, before, href, strong }: { label: string; value: number; before?: number; href: string; strong?: boolean }) {
  return (
    <Link href={href} prefetch={false} title={before === undefined ? undefined : `Antes: ${formatNumber(before)}`} className={cn("group flex items-baseline gap-2", strong && "font-semibold")}>
      <span className="shrink-0 group-hover:underline">{label}</span>
      <span className="min-w-3 flex-1 -translate-y-1 border-b border-dotted border-[#13201c]/30" aria-hidden />
      <span className="tabular">{formatNumber(value)}</span>
      {before === undefined ? null : (
        <span className="min-w-11 text-right text-xs font-normal">
          <Change value={trend(value, before)} />
        </span>
      )}
    </Link>
  )
}

function Rule() {
  return <div className="my-2.5 border-t border-dashed border-[#13201c]/25" aria-hidden />
}
