import Link from "next/link"
import { TrendTag } from "@/components/admin/trend-tag"
import { trend } from "@/lib/admin-goals"
import { ADMIN_TZ, type AdminRange } from "@/lib/admin-range"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDate, toDateKey } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { CHART_KPIS, KPIS, withRange, type getKpis } from "@/server/queries/kpis"

type Data = Awaited<ReturnType<typeof getKpis>>
export type ChartKpi = (typeof CHART_KPIS)[number]

/** Los indicadores como pestañas de una carpeta: la elegida abre su gráfico, con el período anterior detrás. */
export function KpiChart({ data, kpi, range }: { data: Data; kpi: ChartKpi; range: AdminRange }) {
  const { label, hint, money, href } = KPIS[kpi]
  const { bars, total, previous } = data.series[kpi]
  const show = (n: number, isMoney: boolean = money) => (isMoney ? formatMoney(n, "CLP") : formatNumber(n))
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.previous)))
  const height = (n: number) => `${n ? Math.max(4, (n / max) * 100) : 0}%`
  const short = (d: Date) => formatDate(d, ADMIN_TZ, { day: "numeric", month: "short" })
  // Con muchas barras se rotula una de cada tantas, para que las fechas no se monten.
  const every = Math.ceil(bars.length / 5)
  const before = range.days === 1 ? "El día anterior" : `Los ${formatNumber(range.days)} días anteriores`
  return (
    <section aria-label="Indicadores del período">
      <nav aria-label="Elegir indicador" className="relative z-10 -mb-px flex overflow-x-auto [scrollbar-width:none]">
        {CHART_KPIS.map((k) => {
          const s = data.series[k]
          const on = k === kpi
          return (
            <Link
              key={k}
              href={withRange(`/admin?ver=${k}`, range)}
              scroll={false}
              prefetch={false}
              aria-current={on ? "true" : undefined}
              className={cn(
                "min-w-32 flex-1 rounded-t-xl border px-3.5 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                on ? "border-b-card bg-card" : "border-transparent border-b-border text-muted-foreground hover:bg-muted/50",
              )}
            >
              <span className="block text-xs whitespace-nowrap">{KPIS[k].label}</span>
              <span className="flex items-baseline gap-2">
                <span className={cn("tabular font-display text-lg font-semibold", on && "text-foreground")}>{show(s.total, KPIS[k].money)}</span>
                <TrendTag value={trend(s.total, s.previous, KPIS[k].money)} before={show(s.previous, KPIS[k].money)} />
              </span>
            </Link>
          )
        })}
      </nav>
      <div className="rounded-b-xl border bg-card px-4 pt-4 pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <p className="text-muted-foreground">{hint}</p>
          <Link href={withRange(href, range)} prefetch={false} className="font-medium text-primary hover:underline">
            Ver el detalle
          </Link>
        </div>
        <ul className="mt-4 flex h-40 items-end gap-0.5 sm:gap-1" aria-label={`${label} ${range.label}: ${show(total)}`}>
          {bars.map((b) => {
            const when = b.from.getTime() === b.to.getTime() ? short(b.from) : `${short(b.from)} al ${short(b.to)}`
            const text = `${when}: ${show(b.value)}. Antes: ${show(b.previous)}`
            return (
              <li key={b.from.toISOString()} className="h-full min-w-0 flex-1">
                <Link
                  href={withRange(href, { desde: toDateKey(b.from, ADMIN_TZ), hasta: toDateKey(b.to, ADMIN_TZ) })}
                  prefetch={false}
                  title={text}
                  aria-label={text}
                  className="group relative mx-auto flex h-full max-w-10 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="absolute inset-x-0 bottom-0 rounded-sm bg-muted-foreground/20" style={{ height: height(b.previous) }} />
                  <span className="relative w-3/5 rounded-sm bg-primary/80 group-hover:bg-primary" style={{ height: height(b.value) }} />
                </Link>
              </li>
            )
          })}
        </ul>
        <div className="mt-1.5 flex gap-0.5 border-t pt-1 sm:gap-1" aria-hidden>
          {bars.map((b, i) => (
            <span key={b.from.toISOString()} className="tabular relative h-4 min-w-0 flex-1 text-[11px] text-muted-foreground">
              {i % every === 0 ? <span className={cn("absolute whitespace-nowrap", i > bars.length * 0.85 ? "right-0" : "left-0")}>{short(b.from)}</span> : null}
            </span>
          ))}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-primary/80" aria-hidden />
            {data.barDays === 1 ? "Por día" : data.barDays === 7 ? "Por semana" : "Cada 30 días"}: {show(total)}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-muted-foreground/20" aria-hidden />
            {before}: {show(previous)}
          </span>
        </p>
      </div>
    </section>
  )
}
