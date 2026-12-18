"use client"

import * as React from "react"
import { Eye, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { revealSensitive, type RevealInput } from "@/server/actions/admin-customers"
import { cn } from "@/lib/utils"

/** Un dato tapado. Al tocarlo se pide el completo al servidor, que deja anotado quién lo vio. */
export function Reveal({ kind, id, masked, label, className }: { kind: RevealInput["kind"]; id: string; masked: string; label: string; className?: string }) {
  const [value, setValue] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()
  if (value) return <span className={cn("break-all", className)}>{value}</span>
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await revealSensitive({ kind, id })
          if (r.ok && r.data) setValue(r.data.value)
          else toast.error(r.message ?? "No se pudo mostrar")
        })
      }
      title={`${label}. Queda anotado en el registro.`}
      aria-label={`${label}: ${masked}`}
      className={cn("inline-flex max-w-full items-center gap-1.5 rounded text-left underline decoration-dotted underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      <span className="truncate">{masked}</span>
      {pending ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden /> : <Eye className="size-3.5 shrink-0 opacity-60" aria-hidden />}
    </button>
  )
}
