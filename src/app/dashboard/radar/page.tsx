import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Boxes, CalendarX2, Snail, CircleCheck, NotebookPen, Percent, TrendingDown, Truck, Wallet, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/app/page-header"
import { ProUpsell } from "@/components/app/pro-gate"
import { percentChange } from "@/lib/calculations"
import { formatMoney, formatPercent } from "@/lib/currency"
import { monthName, startOfMonth } from "@/lib/dates"
import { roundForecast } from "@/lib/forecast"
import { canUseFeature } from "@/lib/plans"
import type { RadarAlert } from "@/lib/radar"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { trackFeature } from "@/server/feature-usage"
import { getRadar, type MonthForecast } from "@/server/queries/radar"
import { requireBusiness } from "@/server/session"

export const metadata: Metadata = { title: "OrdenRadar" }

const ICON: Record<RadarAlert["kind"], LucideIcon> = {
  ventas: TrendingDown,
  stock: Boxes,
  pagos: Truck,
  fiado: NotebookPen,
  margen: Percent,
  resultado: Wallet,
  vence: CalendarX2,
  parado: Snail,
}

export default async function RadarPage() {
  const ctx = await requireBusiness()
  if (!can(ctx.role, "finances:view")) redirect("/dashboard")
  trackFeature(ctx.businessId, ctx.timezone, "radar")
  const now = new Date()
  const pro = canUseFeature(ctx.business.plan, "tips")
  const { alerts, forecast } = await getRadar({
    businessId: ctx.businessId,
    timezone: ctx.timezone,
    currency: ctx.currency,
    plan: ctx.business.plan,
    fiadoDays: ctx.settings.fiadoDays,
  })
  const urgent = alerts.filter((a) => a.level === "urgente")
  const watch = alerts.filter((a) => a.level === "atento")

  return (
    <div className="space-y-8">
      <PageHeader title="OrdenRadar" description="Lo que conviene atender hoy en tu negocio, calculado con lo que has anotado." />

      <div className={cn("grid items-start gap-8", pro && "lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]")}>
        <div className="min-w-0 space-y-8">
          {alerts.length ? (
            <>
              <AlertList title="Para resolver ya" alerts={urgent} />
              <AlertList title="Para tener en cuenta" alerts={watch} />
            </>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border bg-card p-5">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" />
              <div className="space-y-1">
                <p className="font-semibold">No hay nada urgente</p>
                <p className="text-sm text-muted-foreground">
                  Revisamos {pro ? "tus ventas, stock, márgenes, fiado, vencimientos y pagos a proveedores" : "tu stock, tu fiado y tus vencimientos"}. Mientras más
                  completos estén tus productos (stock y costo), más te puede avisar.
                </p>
              </div>
            </div>
          )}
          {pro ? null : (
            <ProUpsell
              title="Con Pro, OrdenRadar también mira tus ventas"
              text="Pronóstico del mes, aviso cuando las ventas bajan, productos que vendes con poca ganancia y pagos a proveedores por vencer."
            />
          )}
        </div>
        {pro ? (
          <ForecastSheet
            forecast={forecast}
            currency={ctx.currency}
            month={monthName(now, ctx.timezone)}
            previousMonth={monthName(startOfMonth(now, ctx.timezone, -1), ctx.timezone)}
          />
        ) : null}
      </div>
    </div>
  )
}

function AlertList({ title, alerts }: { title: string; alerts: RadarAlert[] }) {
  if (!alerts.length) return null
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {alerts.map((a) => {
          const Icon = ICON[a.kind]
          return (
            <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:flex-nowrap sm:p-5">
              <Icon className={cn("mt-0.5 size-5 shrink-0", a.level === "urgente" ? "text-danger" : "text-warning")} aria-hidden />
              <div className="min-w-0 flex-1 basis-[calc(100%-2.25rem)] space-y-1 sm:basis-0">
                <h3 className="font-semibold text-pretty">{a.title}</h3>
                <p className="text-sm text-pretty text-muted-foreground">{a.detail}</p>
              </div>
              <Button variant={a.level === "urgente" ? "default" : "outline"} size="sm" className="max-sm:ml-9" asChild>
                <Link href={a.href}>{a.action}</Link>
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** El pronóstico, en la misma hoja de cuaderno que el resto de las cuentas. */
function ForecastSheet({ forecast, currency, month, previousMonth }: { forecast: MonthForecast | null; currency: string; month: string; previousMonth: string }) {
  const money = (n: number) => formatMoney(n, currency)
  const sales = forecast?.sales
  const change = sales && forecast.previous.sales > 0 ? percentChange(sales.total, forecast.previous.sales) : null
  return (
    <section aria-labelledby="pronostico" className="space-y-4 rounded-xl border bg-card p-5">
      <h2 id="pronostico" className="font-display text-lg font-semibold tracking-tight">
        Cómo podría cerrar {month}
      </h2>
      {forecast && sales ? (
        <>
          <div>
            <p className="tabular font-display text-3xl font-semibold tracking-tight">{money(roundForecast(sales.total))}</p>
            <p className="text-sm text-muted-foreground">
              en ventas. Con tus días buenos y malos, podría quedar entre {money(roundForecast(sales.low))} y {money(roundForecast(sales.high))}.
            </p>
          </div>
          <dl className="divide-y text-sm">
            <Row label="Llevas vendido" value={money(forecast.month.sales)} />
            {sales.next7 > 0 ? <Row label="Próximos 7 días, aprox." value={money(roundForecast(sales.next7))} /> : null}
            {forecast.previous.sales > 0 ? <Row label={`Vendiste en ${previousMonth}`} value={money(forecast.previous.sales)} /> : null}
            {forecast.expenses !== null ? <Row label="Gastos que esperamos" value={money(forecast.expenses)} /> : null}
          </dl>
          {change !== null && Math.abs(change) >= 0.02 ? (
            <p className="text-sm">
              Vas a un ritmo {formatPercent(Math.abs(change), 0)} {change > 0 ? "mejor" : "más bajo"} que en {previousMonth}.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Es una estimación con el promedio de cada día de la semana en tus últimas 8 semanas. No considera feriados ni temporadas
            {forecast.expenses !== null ? `; los gastos se calculan con los de ${previousMonth}` : ""}.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Para pronosticar necesitamos al menos 3 semanas desde tu primera venta y 8 días con ventas anotadas. Sigue registrando y la cifra aparecerá sola.
        </p>
      )}
    </section>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular font-medium">{value}</dd>
    </div>
  )
}
