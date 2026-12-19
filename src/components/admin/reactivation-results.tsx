import Link from "next/link"
import { TrendTag } from "@/components/admin/trend-tag"
import { pointsTrend, type Trend } from "@/lib/admin-goals"
import type { AdminRange } from "@/lib/admin-range"
import { formatNumber, formatPercent } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { campaignGoal, CONVERSION_DAYS, type ReactivationResult } from "@/server/queries/campaign-stats"
import { withRange } from "@/server/queries/kpis"
import { REMINDER_SEGMENT_KEYS, REMINDER_SEGMENTS } from "@/server/queries/sales-reminders"

const some = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`
type Cell = { label: string; value: string; strong?: boolean; off?: boolean; trend?: Trend | null; before?: string }

/** Qué lograron los recordatorios del período: a cuántas personas se les escribió y cuántas volvieron. */
export function ReactivationResults({ rows, previous, range, tracksDelivery }: { rows: ReactivationResult[]; previous: ReactivationResult[]; range: AdminRange; tracksDelivery: boolean }) {
  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-xl border bg-card">
        {REMINDER_SEGMENT_KEYS.map((key) => {
          const { audience, label } = REMINDER_SEGMENTS[key]
          const r = rows.find((x) => x.audience === audience)
          const b = previous.find((x) => x.audience === audience)
          if (!r)
            return (
              <li key={key} className="flex flex-wrap justify-between gap-x-6 px-4 py-3 text-sm">
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground">No se les escribió en este período</span>
              </li>
            )
          const share = (n: number) => `${formatNumber(n)} (${formatPercent(n / r.people, 0)})`
          const cells: Cell[] = [
            { label: "Personas", value: formatNumber(r.people) },
            tracksDelivery || r.delivered ? { label: "Les llegó", value: share(r.delivered) } : { label: "Les llegó", value: "Sin dato", off: true },
            { label: "Hicieron clic", value: share(r.clicked) },
            {
              label: `Después ${campaignGoal(audience)}`,
              value: share(r.converted),
              strong: r.converted > 0,
              trend: b ? pointsTrend(r.converted, r.people, b.converted, b.people) : null,
              before: b ? `${formatNumber(b.converted)} de ${formatNumber(b.people)}` : undefined,
            },
            { label: "Pagaron después", value: formatNumber(r.paid), strong: r.paid > 0 },
          ]
          const notes = [
            `${some(r.emails, "correo", "correos")}, ${r.automatic === r.emails ? "todos automáticos" : r.automatic ? some(r.automatic, "automático", "automáticos") : "a mano"}`,
            r.bounced ? some(r.bounced, "rebotó", "rebotaron") : "",
            r.waiting ? some(r.waiting, "todavía está a tiempo de responder", "todavía están a tiempo de responder") : "",
          ].filter(Boolean)
          return (
            <li key={key} className="grid gap-x-6 gap-y-3 px-4 py-3.5 text-sm xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] xl:items-center">
              <div className="min-w-0">
                <p className="font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">{notes.join(". ")}.</p>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-[4.5rem_5.5rem_6rem_minmax(0,1fr)_6.5rem]">
                {cells.map((x) => (
                  <div key={x.label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{x.label}</dt>
                    <dd className={cn("tabular flex flex-wrap items-baseline gap-x-2 font-medium", x.strong && "text-primary", x.off && "font-normal text-muted-foreground")}>
                      {x.value}
                      <TrendTag value={x.trend ?? null} before={x.before} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          )
        })}
      </ul>
      <p className="max-w-3xl text-xs text-muted-foreground">
        Cada persona cuenta una vez, aunque haya recibido varios correos, y se mira lo que hizo en los {CONVERSION_DAYS} días siguientes. Que alguien vuelva después del correo no prueba que
        fue por el correo. El detalle de cada envío está en{" "}
        <Link href={withRange("/admin/correos#resultados", range)} prefetch={false} className="text-primary hover:underline">
          Correos
        </Link>
        .
      </p>
    </div>
  )
}
