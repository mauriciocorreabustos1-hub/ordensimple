import { formatNumber } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { ADMIN_TZ } from "@/lib/admin-range"
import type { ActivationFunnel, Cohort, CohortUnit } from "@/server/queries/growth"

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%")

/** Embudo: cada paso con su barra, cuántos llegaron y cuántos se quedaron en el anterior. */
export function FunnelPanel({ data }: { data: ActivationFunnel }) {
  const start = data.steps[0].count
  // Dónde se pierde más gente: el paso que más conviene arreglar.
  const drops = data.steps.slice(1).map((s, i) => data.steps[i].count - s.count)
  const worst = drops.indexOf(Math.max(...drops)) + 1
  return (
    <ol className="divide-y rounded-xl border bg-card">
      {data.steps.map((s, i) => {
        const before = i ? data.steps[i - 1].count : null
        const lost = before !== null ? before - s.count : 0
        return (
          <li key={s.key} className="grid gap-x-5 gap-y-1.5 px-4 py-3 text-sm sm:grid-cols-[13rem_minmax(0,1fr)_7rem] sm:items-center">
            <span className="font-medium">{s.label}</span>
            <span className="order-last h-6 overflow-hidden rounded-md bg-muted sm:order-none" aria-hidden>
              <span className="block h-full rounded-md bg-primary/80" style={{ width: `${start ? Math.max((s.count / start) * 100, s.count ? 1.5 : 0) : 0}%` }} />
            </span>
            <span className="tabular flex items-baseline gap-2 sm:justify-end">
              <strong className="font-display text-lg font-semibold">{formatNumber(s.count)}</strong>
              <span className="text-muted-foreground">{pct(s.count, start)}</span>
            </span>
            {before !== null && lost > 0 ? (
              <span className={i === worst ? "text-xs text-warning sm:col-start-2" : "text-xs text-muted-foreground sm:col-start-2"}>
                {formatNumber(lost)} {lost === 1 ? "persona no llegó" : "personas no llegaron"} desde el paso anterior (avanzó {pct(s.count, before)}){i === worst ? ". Es donde más se pierde" : ""}
              </span>
            ) : null}
          </li>
        )
      })}
    </ol>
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
