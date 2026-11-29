"use client"

import * as React from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Enlace o código para copiar, con su botón. */
export function SellerCopy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = React.useState(false)
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg border border-dashed bg-muted/50 px-3 py-2 font-mono text-sm" title={value}>
        {value}
      </code>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setDone(true)
            setTimeout(() => setDone(false), 1600)
          } catch {}
        }}
      >
        {done ? <Check /> : <Copy />} {done ? "Copiado" : "Copiar"}
      </Button>
    </div>
  )
}
