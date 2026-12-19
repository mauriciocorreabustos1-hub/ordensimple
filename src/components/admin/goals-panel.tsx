import Link from "next/link"
import { GoalsForm } from "@/components/admin/goals-form"
import { countGoal, rate, rateGoal, type GoalProgress, type GoalStatus } from "@/lib/admin-goals"
import { ADMIN_TZ } from "@/lib/admin-range"
import { formatNumber, formatPercent } from "@/lib/currency"
import { monthName } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { withRange, type MonthGoals } from "@/server/queries/kpis"

const STATUS: Record<GoalStatus, { label: string; text: string; bar: string }> = {
  lograda: { label: "Cumplida", text: "text-success", bar: "bg-success" },
  "en-ritmo": { label: "En ritmo", text: "text-success", bar: "bg-primary/80" },
  atrasada: { label: "Bajo la meta", text: "text-warning", bar: "bg-warning" },
  "sin-datos": { label: "Recién parte", text: "text-muted-foreground", bar: "bg-primary/50" },
}

/** Las tres metas del mes: cuántos llegan, cuántos venden y cuántos pagan. */
export function GoalsPanel({ data }: { data: MonthGoals }) {
  const { goals, current, last, range } = data
  const percent = (n: number | null) => (n === null ? "Sin datos" : formatPercent(n, 1))
  const rows: { key: string; label: string; href: string; value: string; goal: string | null; progress: GoalProgress | null; last: string }[] = [
    {
      key: "signups",
      label: "Cuentas nuevas",
      href: withRange("/admin/usuarios?registro=periodo", range),
      value: formatNumber(current.cuenta),
      goal: goals.signups ? formatNumber(goals.signups) : null,
      progress: goals.signups ? countGoal(current.cuenta, goals.signups, data.elapsed, data.days) : null,
      last: formatNumber(last.of.cuenta),
    },
    {
      key: "activation",
      label: "Activación: ya vendieron",
      href: withRange("/admin/usuarios?registro=periodo&paso=venta", range),
      value: percent(rate(current.venta, current.cuenta)),
      goal: goals.activation ? formatPercent(goals.activation / 100, 1) : null,
      progress: goals.activation ? rateGoal(current.venta, current.cuenta, goals.activation) : null,
      last: percent(last.activation),
    },
    {
      key: "conversion",
      label: "Conversión: ya pagan",
      href: withRange("/admin/usuarios?registro=periodo&paso=pago", range),
      value: percent(rate(current.pago, current.cuenta)),
      goal: goals.conversion ? formatPercent(goals.conversion / 100, 1) : null,
      progress: goals.conversion ? rateGoal(current.pago, current.cuenta, goals.conversion) : null,
      last: percent(last.conversion),
    },
  ]
  return (
    <section id="metas" className="scroll-mt-24 space-y-3">
      <div>
        <h2 className="font-semibold">Metas de {monthName(data.month, ADMIN_TZ)}</h2>
        <p className="text-sm text-muted-foreground">Siempre del mes en curso, sin importar las fechas elegidas arriba. Los porcentajes son sobre las cuentas nuevas del mes.</p>
      </div>
      <div className="rounded-xl border bg-card">
        <ul className="divide-y">
          {rows.map((r) => {
            const s = r.progress ? STATUS[r.progress.status] : null
            return (
              <li key={r.key} className="grid gap-x-5 gap-y-1.5 px-4 py-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)_8rem] sm:items-center">
                <Link href={r.href} prefetch={false} className="font-medium hover:underline">
                  {r.label}
                </Link>
                <div className="order-last min-w-0 space-y-1 sm:order-none">
                  {r.progress && s ? (
                    <>
                      <span className="block h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={r.label} aria-valuenow={Math.round(r.progress.share * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <span className={cn("block h-full rounded-full", s.bar)} style={{ width: `${r.progress.share * 100}%` }} />
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        <span className={cn("font-medium", s.text)}>{s.label}.</span> {r.progress.note}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">Sin meta.</span>
                  )}
                </div>
                <p className="sm:text-right">
                  <span className="tabular font-display text-lg font-semibold">{r.value}</span>
                  {r.goal ? <span className="tabular text-muted-foreground"> de {r.goal}</span> : null}
                  <span className="tabular block text-xs text-muted-foreground">Mes pasado: {r.last}</span>
                </p>
              </li>
            )
          })}
        </ul>
        <GoalsForm key={JSON.stringify(goals)} initial={goals} />
      </div>
    </section>
  )
}
