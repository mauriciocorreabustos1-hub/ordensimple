import Link from "next/link"
import { TrendTag } from "@/components/admin/trend-tag"
import { pointsTrend, trend } from "@/lib/admin-goals"
import { formatNumber } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { ADMIN_TZ, type AdminRange } from "@/lib/admin-range"
import { cn } from "@/lib/utils"
import type { ActivationFunnel, Cohort, CohortUnit } from "@/server/queries/growth"
import { withRange } from "@/server/queries/kpis"

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%")

/** Embudo: cada paso con su barra, cuántos llegaron y quiénes se quedaron justo antes. Las dos cifras abren su lista. */
export function FunnelPanel({ data, previous, range }: { data: ActivationFunnel; previous: ActivationFunnel; range: AdminRange }) {
  const start = data.steps[0].count
  // Dónde se queda más gente: el paso que más conviene arreglar.
  const worst = data.steps.reduce((w, s) => (s.stuck > w.stuck ? s : w)).key
  const list = (step: string, missing = false) => withRange(`/admin/usuarios?registro=periodo${step === "cuenta" ? "" : `&paso=${step}`}${missing ? "&falta=1" : ""}`, range)
  return (
    <div className="space-y-2">
      <ol className="divide-y rounded-xl border bg-card">
        {data.steps.map((s, i) => {
          const before = previous.steps[i].count
          return (
            <li key={s.key} className="grid gap-x-5 gap-y-1.5 px-4 py-3 text-sm sm:grid-cols-[13rem_minmax(0,1fr)_12rem] sm:items-center">
              <Link href={list(s.key)} prefetch={false} className="font-medium hover:underline">
                {s.label}
              </Link>
              <span className="order-last h-6 overflow-hidden rounded-md bg-muted sm:order-none" aria-hidden>
                <span className="block h-full rounded-md bg-primary/80" style={{ width: `${start ? Math.max((s.count / start) * 100, s.count ? 1.5 : 0) : 0}%` }} />
              </span>
              <span className="tabular flex items-baseline gap-2 sm:justify-end">
                <strong className="font-display text-lg font-semibold">{formatNumber(s.count)}</strong>
                <span className="text-muted-foreground">{pct(s.count, start)}</span>
                <TrendTag
                  className="sm:min-w-20 sm:text-right"
                  value={i ? pointsTrend(s.count, start, before, previous.of.cuenta) : trend(s.count, before)}
                  before={i ? `${formatNumber(before)} (${pct(before, previous.of.cuenta)})` : formatNumber(before)}
                />
              </span>
              {s.stuck ? (
                <Link
                  href={list(s.key, true)}
                  prefetch={false}
                  className={cn("order-last w-fit text-xs hover:underline sm:order-none sm:col-start-2", s.key === worst ? "text-warning" : "text-muted-foreground")}
                >
                  {s.missing}: {formatNumber(s.stuck)} {s.stuck === 1 ? "persona" : "personas"}
                  {s.key === worst ? ". Es donde más se quedan" : ""}
                </Link>
              ) : null}
            </li>
          )
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        A la derecha, el cambio frente {range.days === 1 ? "al día anterior" : `a los ${formatNumber(range.days)} días anteriores`}, contando lo que ese grupo había hecho a esta misma altura. Un punto es 1 de cada 100 personas.
      </p>
    </div>
  )
}

/** Retención por grupo de llegada. Más oscuro: más personas siguen anotando ventas. */
export function CohortTable({ rows, unit }: { rows: Cohort[]; unit: CohortUnit }) {
  const name = unit === "mes" ? "Mes" : "Semana"
  const most = Math.max(...rows.map((r) => r.periods.length))
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="px-4 py-2.5 font-medium">Llegaron</th>
            <th scope="col" className="px-2 py-2.5 text-right font-medium">Personas</th>
            {Array.from({ length: most }, (_, i) => (
              <th key={i} scope="col" className="px-1 py-2.5 text-center font-medium">
                {i === 0 ? `Misma ${name.toLowerCase()}`.replace("Misma mes", "Mismo mes") : `${name} ${i}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular">
          {rows.map((r) => (
            <tr key={r.from.toISOString()} className="border-b last:border-0">
              <th scope="row" className="px-4 py-1.5 text-left font-medium whitespace-nowrap">
                {unit === "mes" ? formatDate(r.from, ADMIN_TZ, { month: "long", year: "numeric" }) : `Desde el ${formatDate(r.from, ADMIN_TZ, { day: "numeric", month: "short" })}`}
              </th>
              <td className="px-2 py-1.5 text-right">{formatNumber(r.size)}</td>
              {Array.from({ length: most }, (_, i) => {
                const n = r.periods[i]
                if (n === undefined) return <td key={i} />
                const current = i === r.periods.length - 1
                const share = r.size ? n / r.size : 0
                return (
                  <td key={i} className="p-0.5 text-center">
                    <span
                      className={current ? "block rounded-md border border-dashed border-primary/40 py-1.5" : "block rounded-md border border-transparent py-1.5"}
                      style={{ background: `color-mix(in oklab, var(--primary) ${Math.round(share * 45)}%, transparent)` }}
                      title={r.size ? `${formatNumber(n)} de ${formatNumber(r.size)} anotaron ventas${current ? ". Período en curso" : ""}` : "Nadie llegó en este período"}
                    >
                      {r.size ? pct(n, r.size) : "Sin datos"}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
