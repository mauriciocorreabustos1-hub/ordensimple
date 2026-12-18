import { ADMIN_TZ } from "@/lib/admin-range"
import { formatNumber } from "@/lib/currency"
import { formatDateTime } from "@/lib/dates"
import { maskEmail } from "@/lib/mask"
import { cn } from "@/lib/utils"
import { campaignGoal, type CampaignRow } from "@/server/queries/campaign-stats"
import { AUDIENCES, type Audience } from "@/server/queries/campaigns"
import { REMINDER_SEGMENTS } from "@/server/queries/sales-reminders"

const REMINDER_LABEL: Record<string, string> = Object.fromEntries(Object.values(REMINDER_SEGMENTS).map((s) => [s.audience, `Recordatorio: ${s.label.toLowerCase()}`]))

/** "ma•••@x.cl, pe•••@y.cl y 3 más" */
function shortList(emails: string | null, count: number) {
  const list = emails ? emails.split(", ").map(maskEmail) : []
  if (!list.length) return `${formatNumber(count)} personas`
  return list.length > 3 ? `${list.slice(0, 3).join(", ")} y ${list.length - 3} más` : list.join(", ")
}

const audienceLabel = (c: CampaignRow) =>
  c.audience === "DIRECT" ? `Para ${shortList(c.toEmails, c.recipients)}` : (AUDIENCES[c.audience as Audience] ?? REMINDER_LABEL[c.audience] ?? "Planes vencidos")

const lower = (s: string) => s[0].toLowerCase() + s.slice(1)

/** Cada envío con lo que pasó después. Sin datos se dice, en vez de mostrar un cero que no es cierto. */
export function CampaignResults({ rows, tracksDelivery }: { rows: CampaignRow[]; tracksDelivery: boolean }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((c) => {
        const s = c.stats
        const share = (n: number) => (s?.tracked ? ` (${Math.round((n / s.tracked) * 100)}%)` : "")
        const cells: { label: string; value: string; strong?: boolean; off?: boolean }[] = [
          { label: "Enviados", value: formatNumber(c.sentCount) },
          s && (tracksDelivery || s.delivered) ? { label: "Entregados", value: `${formatNumber(s.delivered)}${share(s.delivered)}` } : { label: "Entregados", value: "Sin dato", off: true },
          s?.withButton ? { label: "Hicieron clic", value: `${formatNumber(s.clicked)}${share(s.clicked)}` } : { label: "Hicieron clic", value: s ? "Sin botón" : "Sin dato", off: true },
          s ? { label: `Después ${campaignGoal(c.audience)}`, value: `${formatNumber(s.converted)}${share(s.converted)}`, strong: s.converted > 0 } : { label: "Resultado", value: "Sin dato", off: true },
        ]
        const problems = [
          c.failedCount ? `${formatNumber(c.failedCount)} ${c.failedCount === 1 ? "no salió" : "no salieron"}` : null,
          s?.bounced ? `${formatNumber(s.bounced)} ${s.bounced === 1 ? "rebotó" : "rebotaron"}` : null,
          s?.complained ? `${formatNumber(s.complained)} ${s.complained === 1 ? "lo marcó" : "lo marcaron"} como spam` : null,
          !c.sentAt ? "en curso o interrumpido" : null,
        ].filter(Boolean)
        return (
          <li key={c.id} className="grid gap-x-6 gap-y-3 px-4 py-3.5 text-sm xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] xl:items-center">
            <div className="min-w-0">
              <p className="font-medium text-pretty">{c.subject}</p>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(c.sentAt ?? c.createdAt, ADMIN_TZ)}, {lower(audienceLabel(c))}
                {c.rubros.length ? `. Rubros: ${c.rubros.join(", ")}` : ""}
                {c.couponCode ? `. Código ${c.couponCode}` : ""}
                {c.createdBy === "Automático" ? ". Envío automático" : ""}
              </p>
              {problems.length ? <p className="text-xs text-warning first-letter:uppercase">{problems.join(", ")}</p> : null}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-[4.5rem_6rem_6.5rem_minmax(0,1fr)]">
              {cells.map((x) => (
                <div key={x.label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{x.label}</dt>
                  <dd className={cn("tabular font-medium", x.strong && "text-primary", x.off && "font-normal text-muted-foreground")}>{x.value}</dd>
                </div>
              ))}
            </dl>
          </li>
        )
      })}
    </ul>
  )
}
