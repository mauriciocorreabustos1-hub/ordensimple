import { cn } from "@/lib/utils"

/** Etiqueta de una función nueva que todavía se está probando. */
export function TrialTag({ className }: { className?: string }) {
  return (
    <span title="Función nueva, en prueba. Revisa los datos antes de aprobar." className={cn("inline-block shrink-0 rounded-md border border-warning/50 bg-warning/15 px-1.5 py-0.5 font-sans text-xs leading-none font-medium text-foreground", className)}>
      Prueba
    </span>
  )
}
