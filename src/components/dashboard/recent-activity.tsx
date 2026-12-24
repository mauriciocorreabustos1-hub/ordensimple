import Link from "next/link"
import { HandCoins, PencilLine, Receipt, ShoppingBag, Undo2 } from "lucide-react"
import { PrivateText } from "@/components/app/private-text"
import { ago } from "@/lib/activity-format"
import { settingsHref } from "@/lib/settings-sections"
import type { RecentActivity as Row } from "@/server/queries/recent-activity"

const ICON = { sale: ShoppingBag, return: Undo2, expense: Receipt, payment: HandCoins, change: PencilLine }

export function RecentActivity({ rows, now }: { rows: Row[]; now: Date }) {
  return (
    <section aria-labelledby="actividad" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="actividad" className="font-display text-lg font-semibold tracking-tight">
          Actividad reciente
        </h2>
        <Link href={settingsHref("historial")} className="text-sm font-medium text-primary hover:underline max-sm:py-2">
          Ver cambios
        </Link>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {rows.map((r) => {
          const Icon = ICON[r.kind]
          return (
            <li key={`${r.kind}-${r.id}`}>
              <Link href={r.href} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-accent/40">
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words">
                    <PrivateText>{r.title}</PrivateText>
                  </span>
                  {r.who ? <span className="block truncate text-xs text-muted-foreground">{r.who}</span> : null}
                </span>
                <time dateTime={r.at.toISOString()} className="shrink-0 text-xs text-muted-foreground">
                  {ago(r.at, now)}
                </time>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
