"use client"

import * as React from "react"
import { toast } from "sonner"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { ScaleConfig } from "@/lib/scale"
import { updatePreferences } from "@/server/actions/settings"

const DEFAULT: ScaleConfig = { prefix: "2", codeLength: 5, value: "weight" }
const PREFIXES = ["2", ...Array.from({ length: 10 }, (_, i) => `2${i}`)]

/** Etiquetas de la balanza (peso variable): el formato se elige una vez y la caja las lee solas. */
export function ScaleSettings({ initial, disabled }: { initial: ScaleConfig | null; disabled?: boolean }) {
  const [on, setOn] = React.useState(initial !== null)
  const [cfg, setCfg] = React.useState<ScaleConfig>(initial ?? DEFAULT)
  const [, startTransition] = React.useTransition()

  function save(nextOn: boolean, next: ScaleConfig) {
    setOn(nextOn)
    setCfg(next)
    startTransition(async () => {
      const r = await updatePreferences({ scaleBarcode: nextOn ? next : null })
      if (r.ok) toast.success(nextOn ? "Guardado: la caja lee las etiquetas de la balanza" : "Guardado: sin etiquetas de balanza")
      else toast.error(r.message)
    })
  }

  const valueDigits = 12 - cfg.prefix.length - cfg.codeLength
  const lengths = [4, 5, 6].filter((n) => 12 - cfg.prefix.length - n >= 4)
  // Ejemplo armado con el formato elegido: código 1234 y 0,350 kg (o $3.500).
  const sample = `${cfg.prefix}${"1234".padStart(cfg.codeLength, "0")}${String(cfg.value === "weight" ? 350 : 3500).padStart(valueDigits, "0")}`

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="scale-on" className="space-y-0.5">
          <span className="block text-sm font-medium">Uso etiquetas de balanza</span>
          <span className="block text-xs text-muted-foreground">La etiqueta trae el producto y el peso (o el precio). Al escanearla se agrega con esa cantidad.</span>
        </label>
        <Switch id="scale-on" checked={on} disabled={disabled} onCheckedChange={(v) => save(v, cfg)} />
      </div>
      {on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Empieza con</span>
              <Select value={cfg.prefix} disabled={disabled} onValueChange={(prefix) => save(true, { ...cfg, prefix, codeLength: 12 - prefix.length - cfg.codeLength >= 4 ? cfg.codeLength : 5 })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PREFIXES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Código del producto</span>
              <Select value={String(cfg.codeLength)} disabled={disabled} onValueChange={(v) => save(true, { ...cfg, codeLength: Number(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lengths.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} dígitos
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Después viene</span>
              <Select value={cfg.value} disabled={disabled} onValueChange={(v) => save(true, { ...cfg, value: v as ScaleConfig["value"] })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weight">El peso en gramos</SelectItem>
                  <SelectItem value="price">El precio total</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
            Así se lee una etiqueta: <span className="font-mono text-foreground">{sample}</span> y su dígito final es el producto con código {"1234".padStart(cfg.codeLength, "0")} y{" "}
            {cfg.value === "weight" ? "0,350 kg" : "un total de 3.500"}. En Productos, ponle a cada producto de la balanza su código (por ejemplo 1234) y véndelo por kilo.
          </p>
        </>
      ) : null}
    </div>
  )
}
