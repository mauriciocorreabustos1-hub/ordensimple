"use client"

import * as React from "react"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { addonRule, pickAddons, withAddons, type AddonGroup } from "@/lib/addons"
import { cn } from "@/lib/utils"

/** Al anotar un producto con agregados en la comanda: se eligen aquí y van en el nombre y el precio de la línea. */
export function AddonPicker({
  product,
  money,
  onAdd,
  onCancel,
}: {
  product: { name: string; price: number; addons: AddonGroup[] }
  money: (n: number) => string
  onAdd: (line: { description: string; unitPrice: number }) => void
  onCancel: () => void
}) {
  const [chosen, setChosen] = React.useState<string[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const choice = pickAddons(product.addons, chosen)
  const extra = product.addons.flatMap((g) => g.options).reduce((s, o) => s + (chosen.includes(o.id) ? o.price : 0), 0)
  const toggle = (g: AddonGroup, id: string) => {
    const mine = g.options.map((o) => o.id)
    setError(null)
    setChosen((c) => {
      if (c.includes(id)) return c.filter((x) => x !== id)
      if (g.max === 1) return [...c.filter((x) => !mine.includes(x)), id]
      return c.filter((x) => mine.includes(x)).length >= g.max ? c : [...c, id]
    })
  }
  return (
    <div className="grid gap-3 rounded-xl border bg-muted/30 p-3">
      <p className="flex items-baseline justify-between gap-3 font-semibold">
        {product.name}
        <span className="tabular">{money(product.price + extra)}</span>
      </p>
      {product.addons.map((g) => (
        <fieldset key={g.id}>
          <legend className="mb-1.5 text-sm">
            <span className="font-medium">{g.name}</span> <span className="text-muted-foreground">· {addonRule(g).toLowerCase()}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {g.options.map((o) => {
              const on = chosen.includes(o.id)
              return (
                <button
                  key={o.id}
                  type="button"
                  role={g.max === 1 ? "radio" : "checkbox"}
                  aria-checked={on}
                  onClick={() => toggle(g, o.id)}
                  className={cn("flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm", on && "border-primary bg-accent font-medium")}
                >
                  {on ? <Check className="size-4 text-primary" /> : null}
                  {o.name}
                  {o.price ? <span className="tabular text-muted-foreground">+{money(o.price)}</span> : null}
                </button>
              )
            })}
          </div>
        </fieldset>
      ))}
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="button"
          onClick={() => {
            if ("error" in choice) return setError(choice.error)
            onAdd({ description: withAddons(product.name, choice.label).slice(0, 120), unitPrice: product.price + choice.extra })
          }}
        >
          Agregar a la comanda
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
