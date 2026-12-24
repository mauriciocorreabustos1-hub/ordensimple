import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Boxes, CalendarX2, Snail, CircleCheck, MessageCircle, NotebookPen, Percent, TrendingDown, Truck, Wallet, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/app/page-header"
import { ProUpsell } from "@/components/app/pro-gate"
import { percentChange } from "@/lib/calculations"
import { formatMoney, formatPercent } from "@/lib/currency"
import { formatDate, monthName, startOfMonth } from "@/lib/dates"
import { roundForecast } from "@/lib/forecast"
import { canUseFeature } from "@/lib/plans"
import { cashShortAlert, sortAlerts, type RadarAlert } from "@/lib/radar"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { trackFeature } from "@/server/feature-usage"
import { getRadar, type MonthForecast } from "@/server/queries/radar"
import { getCashForecast, getCashOnHand, getCashOutlook } from "@/server/queries/cashflow"
import { PrivateText } from "@/components/app/private-text"
import { CashForecastWidget, UpcomingPayments } from "@/components/dashboard/plan-widgets"
import { PrivacyToggle } from "@/components/dashboard/dashboard-controls"
import { DebtReminderButton } from "@/components/contacts/debt-reminder-button"
import { canCollectOnline } from "@/server/mp-marketplace"
import type { OverdueDebtor } from "@/server/queries/fiado"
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
  const cashflow = canUseFeature(ctx.business.plan, "cashflowPlus")
  const [{ alerts: found, forecast, debtors }, cash, outlook] = await Promise.all([
    getRadar({
      businessId: ctx.businessId,
      timezone: ctx.timezone,
      currency: ctx.currency,
      plan: ctx.business.plan,
      fiadoDays: ctx.settings.fiadoDays,
    }),
    cashflow ? getCashOnHand(ctx.businessId, ctx.settings) : Promise.resolve(null),
    cashflow ? getCashOutlook(ctx, now) : Promise.resolve(null),
  ])
  const cashForecast = outlook ? await getCashForecast(ctx, outlook, cash, now) : null
  const money = (n: number) => formatMoney(n, ctx.currency)
  // Si ya avisa que esta semana no alcanza, no se repite con el pronóstico de 4 semanas.
  const short = cash !== null && !found.some((a) => a.id === "caja-corta") ? cashForecast?.expected.short : null
  const cashAlert = short
    ? cashShortAlert({ week: short.week, day: formatDate(short.start, ctx.timezone, { day: "numeric", month: "short" }), missing: short.missing }, debtors.reduce((s, d) => s + d.overdue, 0), ctx.currency)
    : null
  const alerts = sortAlerts([...found, cashAlert])
  const collect = debtors.length ? <Collect debtors={debtors} businessName={ctx.business.name} onlinePay={await canCollectOnline(ctx.businessId)} money={money} now={now} /> : null
  const urgent = alerts.filter((a) => a.level === "urgente")
  const watch = alerts.filter((a) => a.level === "atento")

  return (
    <div className="space-y-8" data-private>
      <PageHeader
        title="OrdenRadar"
        description="Lo que conviene atender hoy en tu negocio, del más urgente al menos, calculado con lo que has anotado."
        actions={<PrivacyToggle />}
      />

      <div className={cn("grid items-start gap-8", pro && "lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]")}>
        <div className="min-w-0 space-y-8">
          {alerts.length ? (
            <>
              <AlertList title="Para resolver ya" alerts={urgent} money={money} collect={collect} />
              <AlertList title="Para tener en cuenta" alerts={watch} money={money} collect={collect} />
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
          <div className="space-y-8">
            <ForecastSheet
              forecast={forecast}
              currency={ctx.currency}
              month={monthName(now, ctx.timezone)}
              previousMonth={monthName(startOfMonth(now, ctx.timezone, -1), ctx.timezone)}
            />
            {outlook ? (
              <>
                <CashForecastWidget warn={!cashAlert} forecast={cashForecast} timezone={ctx.timezone} money={money} />
                <UpcomingPayments payments={outlook.payables} now={now} timezone={ctx.timezone} money={money} />
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function AlertList({ title, alerts, money, collect }: { title: string; alerts: RadarAlert[]; money: (n: number) => string; collect: React.ReactNode }) {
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
                <h3 className="font-semibold text-pretty"><PrivateText>{a.title}</PrivateText></h3>
                <p className="text-sm text-pretty text-muted-foreground"><PrivateText>{a.detail}</PrivateText></p>
                {/* Por esto va en este orden: primero lo urgente, y dentro de cada grupo, lo que toca la caja y donde hay más plata en juego. */}
                {a.amount > 0 && !`${a.title} ${a.detail}`.includes(money(a.amount)) ? (
                  <p className="text-xs text-muted-foreground">
                    Plata en juego, aprox.: <span className="tabular font-medium text-foreground">{money(a.amount)}</span>
                  </p>
                ) : null}
                {a.id === "fiado-vencido" ? collect : null}
              </div>
              <Button variant={a.level === "urgente" ? "default" : "outline"} size="sm" className="max-sm:ml-9" asChild>
                <Link href={a.href}>{a.id === "fiado-vencido" ? "Ver todo el fiado" : a.action}</Link>
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A quién cobrarle primero: los que más tienen atrasado, con su último abono y el mensaje de WhatsApp listo. */
function Collect({ debtors, businessName, onlinePay, money, now }: { debtors: OverdueDebtor[]; businessName: string; onlinePay: boolean; money: (n: number) => string; now: Date }) {
  const top = [...debtors].sort((a, b) => b.overdue - a.overdue).slice(0, 3)
  const share = top.reduce((s, d) => s + d.overdue, 0) / debtors.reduce((s, d) => s + d.overdue, 0)
  const ago = (d: Date) => {
    const n = Math.floor((now.getTime() - d.getTime()) / 86_400_000)
    return n <= 0 ? "hoy" : n === 1 ? "ayer" : `hace ${n} días`
  }
  return (
    <div className="pt-1">
      {debtors.length > 3 ? <p className="text-sm">Empieza por estos 3: son el {formatPercent(share, 0)} de lo atrasado.</p> : null}
      <ul className="divide-y">
        {top.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
            <Link href={`/dashboard/clientes/${d.id}`} className="min-w-0 text-sm hover:text-primary">
              <span className="block truncate font-medium">{d.name}</span>
              <span className="block text-xs text-muted-foreground">
                <span className="tabular font-medium text-foreground">{money(d.overdue)}</span> atrasado. {d.lastPayment ? `Último abono ${ago(d.lastPayment)}` : "Nunca ha abonado"}
              </span>
            </Link>
            <Button variant="outline" size="sm" asChild className="shrink-0">
              <DebtReminderButton customerId={d.id} customerName={d.name} phone={d.phone} businessName={businessName} amountText={money(d.balance)} onlinePay={onlinePay} ariaLabel={`Cobrar a ${d.name} por WhatsApp`}>
                <MessageCircle /> Cobrar
              </DebtReminderButton>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** El pronóstico, en la misma hoja de cuaderno que el resto de las cuentas. */
function ForecastSheet({ forecast, currency, month, previousMonth }: { forecast: MonthForecast | null; currency: string; month: string; previousMonth: string }) {
  const money = (n: number) => formatMoney(n, currency)
  const sales = forecast?.sales
  // Solo contra un mes pasado completo: si empezaste a anotar a mitad de mes, la comparación engañaría.
  const change = sales && forecast.previousComplete && forecast.previous.sales > 0 ? percentChange(sales.total, forecast.previous.sales) : null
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
              en ventas. Con tus días buenos y malos, podría quedar entre <span className="tabular">{money(roundForecast(sales.low))}</span> y <span className="tabular">{money(roundForecast(sales.high))}</span>.
            </p>
          </div>
          <dl className="divide-y text-sm">
            <Row label="Llevas vendido" value={money(forecast.month.sales)} />
            {sales.next7 > 0 ? <Row label="Próximos 7 días, aprox." value={money(roundForecast(sales.next7))} /> : null}
            {forecast.previous.sales > 0 ? (
              <Row label={forecast.previousComplete ? `Vendiste en ${previousMonth}` : `Vendiste en ${previousMonth} (desde que empezaste)`} value={money(forecast.previous.sales)} />
            ) : null}
            {forecast.profit !== null ? <Row label="Utilidad estimada" value={money(roundForecast(forecast.profit))} /> : null}
            {forecast.profit === null && forecast.expenses !== null ? <Row label="Gastos que esperamos" value={money(forecast.expenses)} /> : null}
            {forecast.profit === null && forecast.expenses !== null ? <Row label="Ventas menos gastos, aprox." value={money(roundForecast(sales.total) - forecast.expenses)} /> : null}
          </dl>
          {change !== null && Math.abs(change) >= 0.02 ? (
            <p className="text-sm">
              Vas a un ritmo {formatPercent(Math.abs(change), 0)} {change > 0 ? "mejor" : "más bajo"} que en {previousMonth}.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Son ventas, no plata en caja: lo fiado entra cuando te lo pagan. Es una estimación con el promedio de cada día de la semana en tus últimas 8 semanas. No considera feriados ni temporadas
            {forecast.profit !== null ? `; la utilidad usa tu margen real y gastos como los de ${previousMonth}` : forecast.expenses !== null ? `; los gastos se calculan con los de ${previousMonth}` : ""}.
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
