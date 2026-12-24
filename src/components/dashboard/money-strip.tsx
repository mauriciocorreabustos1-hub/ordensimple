import Link from "next/link"
import { ChevronRight, Lock } from "lucide-react"
import { DateRangeFilter } from "@/components/app/date-range-filter"
import { ChangeBadge, DiffBadge, STAT_GROUP } from "@/components/app/stat-card"
import { percentChange } from "@/lib/calculations"
import { cn } from "@/lib/utils"
import type { MoneySummary } from "@/server/queries/money"

/**
 * Ventas, cobrado, por cobrar, gastos, flujo de caja y utilidad, cada una con lo que significa: son cifras distintas y
 * confundirlas es lo que más enreda las cuentas. Cada una abre el detalle que la explica. "Por cobrar" es lo que te deben
 * hoy (de cualquier fecha), por eso no se compara con otro período.
 */
export function MoneyStrip({
  current,
  previous,
  desde,
  hasta,
  timezone,
  money,
  compareLabel,
  cashflow,
  results,
  planHref,
  limited,
  receivables,
  vatLabel,
  partialSince,
}: {
  current: MoneySummary
  previous: MoneySummary
  desde: string
  hasta: string
  timezone: string
  money: (n: number) => string
  /** "que del 1 al 20 de noviembre". */
  compareLabel: string
  /** El plan incluye flujo de caja y resultados (si no, se invita a Pro sin mostrar la cifra). */
  cashflow: boolean
  results: boolean
  planHref: string
  /** Se pidió una fecha que el plan no incluye. */
  limited: boolean
  /** Fiado pendiente hoy; null si ya se muestra en "Tu caja" o el plan no incluye clientes. */
  receivables: { total: number; count: number } | null
  /** "IVA" si el negocio lo cobra; null si no. */
  vatLabel: string | null
  /** El período anterior empieza antes de la primera venta: compararlo engañaría. Fecha en texto ("3 nov"). */
  partialSince: string | null
}) {
  const range = `?desde=${desde}&hasta=${hasta}`
  const cells = [
    { label: "Ventas", hint: "Todo lo que vendiste, también lo fiado.", value: current.sales, before: previous.sales, href: `/dashboard/ventas${range}`, percent: true, open: true },
    { label: "Cobrado", hint: "Lo que ya entró: ventas pagadas y abonos.", value: current.collected, before: previous.collected, href: cashflow ? `/dashboard/flujo-caja?mes=${hasta.slice(0, 7)}` : "/dashboard/clientes?segmento=deben", percent: true, open: true },
    ...(receivables
      ? [{ label: "Por cobrar", hint: "Fiado que te deben hoy, de cualquier fecha.", value: receivables.total, before: 0, href: "/dashboard/clientes?segmento=deben", open: true, note: receivables.count ? `${receivables.count} ${receivables.count === 1 ? "cliente" : "clientes"} con deuda` : "Nadie te debe" }]
      : []),
    { label: "Gastos", hint: "Los del período, aunque los pagues después.", value: current.expenses, before: previous.expenses, href: `/dashboard/gastos${range}`, percent: true, invert: true, open: true },
    { label: "Flujo de caja", hint: "Lo que entró menos lo que salió, con aportes y retiros.", value: current.cashFlow, before: previous.cashFlow, href: `/dashboard/flujo-caja?mes=${hasta.slice(0, 7)}`, open: cashflow },
    { label: "Utilidad", hint: current.costKnown ? `Lo que ganaste: ventas${vatLabel ? ` sin ${vatLabel}` : ""} menos el costo de lo vendido y los gastos.` : "Falta el costo de tus productos: la utilidad real es menor.", value: current.profit ?? 0, before: previous.profit ?? 0, href: "/dashboard/resultados", open: results, skip: !current.costKnown || !previous.costKnown },
  ]
  return (
    <section aria-labelledby="dinero" className="space-y-3">
      <h2 id="dinero" className="font-display text-lg font-semibold tracking-tight">
        Tu dinero en el período
      </h2>
      <DateRangeFilter desde={desde} hasta={hasta} timezone={timezone} />
      {limited ? (
        <p className="text-sm text-muted-foreground">
          En el plan Gratis ves este mes y el anterior.{" "}
          <Link href={planHref} className="font-medium text-primary hover:underline">
            Ver cualquier fecha con Pro
          </Link>
        </p>
      ) : null}
      {partialSince ? (
        <p className="text-sm text-muted-foreground">
          No comparamos con el período anterior: tu primera venta anotada es del {partialSince}, así que ese período está incompleto.
        </p>
      ) : null}
      <ul className={cn("grid sm:grid-cols-2", cells.length === 6 ? "lg:grid-cols-3" : "lg:grid-cols-5", STAT_GROUP)}>
        {cells.map((c, i) => (
          <li key={c.label} className={cn("bg-card", i === 0 && cells.length === 5 && "sm:max-lg:col-span-2")}>
            <Link href={c.open ? c.href : planHref} className="group flex h-full flex-col gap-1.5 p-4 transition-colors hover:bg-accent/40">
              <span className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
                {c.label}
                <ChevronRight className="size-4 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" aria-hidden />
              </span>
              {c.open ? (
                <>
                  <span className={cn("tabular text-xl font-semibold tracking-tight", c.value < 0 && "text-danger")}>{money(c.value)}</span>
                  {"note" in c ? (
                    <span className="text-xs text-muted-foreground">{c.note}</span>
                  ) : partialSince ? null : "skip" in c && c.skip ? (
                    // Con costos en un período y sin costos en el otro, la diferencia no dice nada.
                    <span className="text-xs text-muted-foreground">Sin datos para comparar: faltan costos</span>
                  ) : c.percent ? (
                    <ChangeBadge change={percentChange(c.value, c.before)} label={compareLabel} invert={c.invert} />
                  ) : (
                    <DiffBadge current={c.value} previous={c.before} money={money} label={compareLabel} />
                  )}
                </>
              ) : (
                <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
                  <Lock className="size-3.5" aria-hidden />
                  Verlo con Pro
                </span>
              )}
              <span className="mt-auto pt-1 text-xs leading-relaxed text-muted-foreground">{c.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
