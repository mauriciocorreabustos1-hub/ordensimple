import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ACTIVITY_AREA_KEYS, ACTIVITY_AREAS, type ActivityArea } from "@/lib/activity-areas"
import { formatDate } from "@/lib/dates"
import { settingsHref } from "@/lib/settings-sections"
import { cn } from "@/lib/utils"
import { listActivity } from "@/server/activity"

/** Quién cambió o borró algo en el negocio. Solo se lee: nadie puede editarlo ni borrarlo. */
export async function ActivityHistory({ businessId, timezone, area, page }: { businessId: string; timezone: string; area?: string; page?: string }) {
  const current = ACTIVITY_AREA_KEYS.find((a) => a === area) ?? null
  const n = Math.min(200, Math.max(1, Math.floor(Number(page)) || 1))
  const { rows, more } = await listActivity(businessId, current, n)
  const href = (a: ActivityArea | null, p = 1) => `${settingsHref("historial")}${a ? `&tema=${a}` : ""}${p > 1 ? `&pagina=${p}` : ""}`
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Ventas, gastos, precios y permisos que alguien cambió o eliminó. Se guarda un año y nadie puede modificarlo.</p>
      <nav aria-label="Filtrar el historial" className="flex flex-wrap gap-2">
        {[null, ...ACTIVITY_AREA_KEYS].map((a) => (
          <Link
            key={a ?? "todo"}
            href={href(a)}
            aria-current={a === current ? "true" : undefined}
            className={cn("inline-flex min-h-9 items-center rounded-lg border px-3 text-sm max-sm:min-h-10", a === current ? "border-primary/40 bg-primary/10 font-medium text-primary" : "bg-card hover:bg-muted")}
          >
            {a ? ACTIVITY_AREAS[a] : "Todo"}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id} className="px-4 py-3 text-sm">
              <p className="break-words">{r.summary}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {r.userName}, {formatDate(r.createdAt, timezone, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">{n > 1 ? "No hay más cambios." : "Aún no hay cambios anotados. Desde ahora, aquí verás quién editó o eliminó algo."}</p>
      )}
      {n > 1 || more ? (
        <div className="flex justify-between gap-2">
          {n > 1 ? (
            <Button variant="outline" asChild>
              <Link href={href(current, n - 1)}>Más recientes</Link>
            </Button>
          ) : (
            <span />
          )}
          {more ? (
            <Button variant="outline" asChild>
              <Link href={href(current, n + 1)}>Anteriores</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
