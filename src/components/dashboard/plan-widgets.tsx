import Link from "next/link"
import { ChevronRight, Target } from "lucide-react"
import { ChangeBadge, STAT_GROUP } from "@/components/app/stat-card"
import { percentChange } from "@/lib/calculations"
import { formatDate } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { daysUntil } from "@/lib/vat"
import { PrivateText } from "@/components/app/private-text"
import type { CashForecast, CashOutlook, UpcomingPayment } from "@/server/queries/cashflow"
import type { BranchRow } from "@/server/queries/branches"

/** La meta de ganancia del mes (Herramientas, Meta de ganancia) convertida en ventas, con lo que llevas y lo que falta. */
export function GoalWidget({
  goal,
  sold,
  forecast,
  profit,
  projectedProfit,
  daysLeft,
  month,
  money,
}: {
  goal: { targetProfit: number; salesNeeded: number } | null
  sold: number
  /** Cómo podría cerrar el mes en ventas (OrdenRadar), si hay historia para estimarlo. */
  forecast: number | null
  /** Utilidad del mes hasta hoy (Resultados), si el plan la incluye. */
  profit: number | null
  /** Utilidad estimada al cierre, con el margen real; null si no se puede estimar. */
  projectedProfit: number | null
  /** Días que quedan, contando hoy. */
  daysLeft: number
  month: string
  money: (n: number) => string
}) {
  if (!goal) {
    return (
      <Link href="/dashboard/herramientas/meta" className="flex items-center gap-3 rounded-2xl border border-dashed bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40">
        <Target className="size-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Ponte una meta para {month}</span>
          <span className="block text-sm text-muted-foreground">Dinos cuánto quieres ganar y te decimos cuánto vender cada día.</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    )
  }
  const progress = goal.salesNeeded > 0 ? Math.min(1, sold / goal.salesNeeded) : 0
  const missing = Math.max(0, goal.salesNeeded - sold)
  const perDay = daysLeft > 0 ? Math.ceil(missing / daysLeft) : missing
  const onTrack = forecast !== null ? forecast >= goal.salesNeeded : null
  const gap = projectedProfit === null ? 0 : goal.targetProfit - projectedProfit
  return (
    <section aria-labelledby="meta-mes" className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="meta-mes" className="font-display text-lg font-semibold tracking-tight">
          Meta de {month}
        </h2>
        <Link href="/dashboard/herramientas/meta" className="shrink-0 text-sm font-medium text-primary hover:underline">
          Cambiar
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Ganar <strong className="tabular text-foreground">{money(goal.targetProfit)}</strong>. Para eso necesitas vender{" "}
        <strong className="tabular text-foreground">{money(goal.salesNeeded)}</strong>.
      </p>
      <div className="space-y-1.5">
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Avance de la meta">
          <div className={cn("h-full rounded-full", progress >= 1 ? "bg-success" : "bg-primary")} style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="flex justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Llevas <span className="tabular font-medium text-foreground">{money(sold)}</span>
          </span>
          <span className="tabular">{Math.floor(progress * 100)} %</span>
        </p>
      </div>
      <dl className="divide-y text-sm">
        {missing > 0 ? (
          <Row label={daysLeft > 1 ? `Te faltan, por día (${daysLeft} días)` : "Te falta hoy"} value={money(perDay)} />
        ) : (
          <p className={cn("py-2 font-medium", gap > 0 ? "text-warning" : "text-success")}>{gap > 0 ? "Ya vendiste lo planeado, pero con tu margen y tus gastos no llegarías a la meta." : "Ya vendiste lo que necesitabas este mes."}</p>
        )}
        {forecast !== null && missing > 0 ? (
          <Row label="Al ritmo actual cerrarías en" value={money(forecast)} tone={onTrack ? "text-success" : "text-warning"} />
        ) : null}
        {profit !== null ? <Row label="Utilidad hasta hoy" value={money(profit)} tone={profit < 0 ? "text-danger" : undefined} /> : null}
        {projectedProfit !== null ? <Row label="Utilidad estimada al cierre" value={money(projectedProfit)} tone={projectedProfit < 0 ? "text-danger" : gap > 0 ? "text-warning" : "text-success"} /> : null}
      </dl>
    </section>
  )
}

/** Lo que hay y lo que falta por entrar y salir: la plata de hoy, lo que te deben y lo que tienes que pagar. */
export function LiquidityStrip({
  cash,
  outlook,
  overdue,
  fiadoDays,
  money,
}: {
  cash: number | null
  outlook: CashOutlook
  /** Fiado que pasó del plazo que fijó el negocio. */
  overdue: { total: number; count: number }
  fiadoDays: number
  money: (n: number) => string
}) {
  const cells = [
    {
      label: "En caja y banco",
      href: "/dashboard/balance",
      value: cash,
      hint: cash === null ? "Escribe cuánta plata tienes hoy en Balance y la seguimos con lo que anotes." : "Lo que declaraste en Balance más lo que has anotado desde entonces.",
    },
    {
      label: "Te deben",
      href: "/dashboard/clientes?segmento=deben",
      value: outlook.fiadoTotal,
      hint: !outlook.fiadoCount ? "Nadie te debe fiado." : `${outlook.fiadoCount} ${outlook.fiadoCount === 1 ? "cliente" : "clientes"}, de cualquier fecha.`,
      alert: overdue.total > 0 ? `${money(overdue.total)} con más de ${fiadoDays} días` : null,
    },
    {
      label: "Por pagar en 30 días",
      href: "/dashboard/flujo-caja",
      value: outlook.payablesTotal,
      hint: outlook.payables.length ? "Proveedores, gastos fijos, cuotas e impuestos." : "No tienes pagos anotados.",
      alert: cash !== null && outlook.payablesTotal > cash ? `${money(outlook.payablesTotal - Math.max(0, cash))} más de lo que tienes hoy` : null,
    },
  ]
  return (
    <ul className={cn("grid sm:grid-cols-3", STAT_GROUP)}>
      {cells.map((c) => (
        <li key={c.label} className="bg-card">
          <Link href={c.href} className="group flex h-full flex-col gap-1.5 p-4 transition-colors hover:bg-accent/40">
            <span className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
              {c.label}
              <ChevronRight className="size-4 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" aria-hidden />
            </span>
            {c.value === null ? (
              <span className="text-sm font-medium text-primary">Anotar mi plata de hoy</span>
            ) : (
              <span className={cn("tabular text-xl font-semibold tracking-tight", c.value < 0 && "text-danger")}>{money(c.value)}</span>
            )}
            {c.alert ? (
              <span className="text-xs font-medium text-danger">
                <PrivateText>{c.alert}</PrivateText>
              </span>
            ) : null}
            <span className="mt-auto pt-1 text-xs leading-relaxed text-muted-foreground">{c.hint}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

const PAYMENT_HREF: Record<UpcomingPayment["kind"], string> = {
  supplier: "/dashboard/proveedores#pagos",
  fixed: "/dashboard/gastos",
  loan: "/dashboard/balance#prestamos",
  tax: "/dashboard/resultados",
}

/** Los próximos pagos, del más próximo a vencer (o atrasado) en adelante. */
export function UpcomingPayments({ payments, now, timezone, money, limit = 5 }: { payments: UpcomingPayment[]; now: Date; timezone: string; money: (n: number) => string; limit?: number }) {
  const rest = payments.slice(limit)
  return (
    <section aria-labelledby="proximos-pagos" className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
      <h3 id="proximos-pagos" className="font-semibold">
        Próximos pagos
      </h3>
      {payments.length ? (
        <ul className="divide-y text-sm">
          {payments.slice(0, limit).map((p) => {
            const days = daysUntil(p.dueDate, now, timezone)
            const when = days < 0 ? `Atrasado ${-days} ${days === -1 ? "día" : "días"}` : days === 0 ? "Vence hoy" : days === 1 ? "Vence mañana" : `Vence el ${formatDate(p.dueDate, timezone, { day: "numeric", month: "short" })}`
            return (
              <li key={p.id}>
                <Link href={PAYMENT_HREF[p.kind]} className="flex items-center justify-between gap-3 py-2.5 hover:text-primary">
                  <span className="min-w-0">
                    <span className="block truncate">{p.description}</span>
                    <span className="block text-xs text-muted-foreground">
                      <span className={cn(days <= 0 && "font-medium text-danger")}>{when}</span>
                      {p.detail ? `. ${p.detail}` : ""}
                    </span>
                  </span>
                  <span className="tabular shrink-0 font-medium">{money(p.amount)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No tienes pagos anotados para los próximos 30 días. Anota tus facturas por pagar y tus gastos fijos para verlos aquí.</p>
      )}
      {rest.length ? (
        <Link href="/dashboard/flujo-caja" className="mt-auto text-sm font-medium text-primary hover:underline">
          Ver {rest.length} más por <span className="tabular">{money(rest.reduce((s, p) => s + p.amount, 0))}</span>
        </Link>
      ) : null}
    </section>
  )
}

/** Pronóstico de caja: lo que entraría y saldría en cada una de las próximas 4 semanas, y lo que quedaría. */
export function CashForecastWidget({ forecast, timezone, money, warn = true }: { forecast: CashForecast | null; timezone: string; money: (n: number) => string; /** Falso si la pantalla ya muestra el aviso de que no alcanza. */ warn?: boolean }) {
  const short = forecast?.expected.short
  const slowShort = forecast?.cash === null ? null : forecast?.slow.short
  const day = (d: Date) => formatDate(d, timezone, { day: "numeric", month: "short" })
  return (
    <section aria-labelledby="caja-semanas" className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:p-5">
      <h3 id="caja-semanas" className="font-semibold">
        Próximas 4 semanas
      </h3>
      {forecast ? (
        <>
          {short && !warn ? null : (
            <p className={cn("text-sm", short ? "font-medium text-danger" : slowShort ? "font-medium text-warning" : "text-muted-foreground")}>
              {short
                ? `En la semana del ${day(short.start)} ${forecast.cash === null ? "habría salido más de lo que entra" : "no te alcanzaría la plata"}. ${forecast.paidUp && !forecast.paidUp.short ? "Alcanzaría si te pagan lo que te deben." : "Pide más plazo o deja para después lo que pueda esperar."}`
                : slowShort
                  ? `Te alcanza al ritmo de siempre, pero si vendes poco te faltaría plata en la semana del ${day(slowShort.start)}.`
                  : forecast.cash === null
                    ? "Lo que sueles cobrar alcanza para lo que tienes que pagar."
                    : "Con lo que tienes y lo que sueles cobrar, te alcanza para tus pagos."}
            </p>
          )}
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-normal">Semana del</th>
                <th className="py-1 text-right font-normal">Entra</th>
                <th className="py-1 text-right font-normal">Sale</th>
                <th className="py-1 text-right font-normal">{forecast.cash === null ? "Acumulado" : "Quedaría"}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {forecast.weeks.map((w) => (
                <tr key={w.start.toISOString()}>
                  <td className="py-1.5">{day(w.start)}</td>
                  <td className="tabular py-1.5 text-right">{money(w.inflow)}</td>
                  <td className="tabular py-1.5 text-right">{money(w.outflow)}</td>
                  <td className={cn("tabular py-1.5 text-right font-medium", w.balance < 0 && "text-danger")}>{money(w.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <h4 className="text-xs text-muted-foreground">{forecast.cash === null ? "Acumulado al final si…" : "Al final te quedarían si…"}</h4>
            <dl className="divide-y text-sm">
              <Row label="Vendes como en tus 2 semanas más flojas" value={money(forecast.slow.end)} tone={forecast.slow.end < 0 ? "text-danger" : undefined} />
              {forecast.paidUp ? <Row label="Te pagan todo el fiado que te deben hoy" value={money(forecast.paidUp.end)} tone={forecast.paidUp.end < 0 ? "text-danger" : undefined} /> : null}
            </dl>
          </div>
          <p className="text-xs text-pretty text-muted-foreground">
            Estimado con tus últimas 4 semanas
            {forecast.fiadoIn > 0 ? (
              <>
                ; incluye <span className="tabular">{money(forecast.fiadoIn)}</span> de fiado, lo que sueles recuperar
              </>
            ) : null}
            . No cuenta feriados, temporadas ni retiros{forecast.cash === null ? ", ni la plata que ya tienes" : ""}.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Necesitamos 4 semanas de ventas anotadas para pronosticar tu caja. Sigue registrando y aparecerá aquí.</p>
      )}
    </section>
  )
}

/** Cómo va cada sucursal este mes, comparada con las mismas fechas del mes pasado. */
export function BranchesWidget({ rows, currentId, money }: { rows: BranchRow[]; currentId: string; money: (n: number, currency: string) => string }) {
  const sameCurrency = new Set(rows.map((r) => r.currency)).size === 1
  const total = rows.reduce((s, r) => s + r.month.sales, 0)
  return (
    <section aria-labelledby="sucursales" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="sucursales" className="font-display text-lg font-semibold tracking-tight">
          Tus sucursales este mes
        </h2>
        <Link href="/dashboard/sucursales" className="shrink-0 text-sm font-medium text-primary hover:underline">
          Ver sucursales
        </Link>
      </div>
      <ul className={cn("grid sm:grid-cols-2", STAT_GROUP)}>
        {rows.map((r) => {
          const result = r.month.sales - r.month.expenses
          return (
            <li key={r.id} className="space-y-1.5 bg-card p-4 sm:last:odd:col-span-2">
              <p className="flex items-center gap-2 text-sm font-medium">
                <span className="min-w-0 truncate">{r.name}</span>
                {r.id === currentId ? <span className="shrink-0 rounded-full bg-muted px-1.5 text-[0.7rem] text-muted-foreground">Esta</span> : null}
              </p>
              <p className="tabular text-xl font-semibold tracking-tight">{money(r.month.sales, r.currency)}</p>
              <ChangeBadge change={percentChange(r.month.sales, r.previous.sales)} label="que en las mismas fechas del mes pasado" />
              <p className="text-xs text-muted-foreground">
                Ventas menos gastos: <span className={cn("tabular font-medium", result < 0 ? "text-danger" : "text-foreground")}>{money(result, r.currency)}</span>
                {sameCurrency && total > 0 && r.month.sales > 0 ? `, ${Math.round((r.month.sales / total) * 100)} % de todo lo vendido` : ""}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("tabular font-medium", tone)}>{value}</dd>
    </div>
  )
}
