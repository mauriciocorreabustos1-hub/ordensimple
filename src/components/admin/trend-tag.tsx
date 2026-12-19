import type { Trend } from "@/lib/admin-goals"
import { cn } from "@/lib/utils"

const TONE = { up: "text-success", down: "text-danger", same: "text-muted-foreground" } as const

/** El cambio frente al período anterior. `before` queda como texto de ayuda. */
export function TrendTag({ value, before, className }: { value: Trend | null; before?: string; className?: string }) {
  if (!value) return null
  return (
    <span className={cn("tabular text-xs font-medium whitespace-nowrap", TONE[value.tone], className)} title={before ? `En el período anterior: ${before}` : undefined}>
      {value.label}
    </span>
  )
}
