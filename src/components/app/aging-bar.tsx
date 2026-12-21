import type { AgingBucket } from "@/lib/aging"
import { cn } from "@/lib/utils"

const BAR = { ok: "bg-success", warn: "bg-warning", danger: "bg-danger" } as const

/** Cuánto se debe según su antigüedad: una barra repartida y el monto de cada tramo. */
export function AgingBar({ title, buckets, money, unit }: { title: string; buckets: AgingBucket[]; money: (n: number) => string; /** Qué se cuenta: ["cliente", "clientes"]. */ unit: [string, string] }) {
  const total = buckets.reduce((s, b) => s + b.total, 0)
  if (!total) return null
  return (
    <section aria-label={title} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {buckets
          .filter((b) => b.total > 0)
          .map((b) => (
            <span key={b.label} className={BAR[b.tone]} style={{ width: `${Math.max(2, (b.total / total) * 100)}%` }} />
          ))}
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {buckets.map((b) => (
          <div key={b.label} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <span className={cn("size-2 shrink-0 rounded-full", BAR[b.tone])} aria-hidden />
              {b.label}
            </dt>
            <dd className={cn("tabular font-semibold", b.tone === "danger" && b.total > 0 && "text-danger")}>
              {money(b.total)}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {b.count} {b.count === 1 ? unit[0] : unit[1]}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
