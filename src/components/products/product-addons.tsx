"use client"

import * as React from "react"
import { Plus, X } from "lucide-react"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addonId, addonRule, type AddonGroup } from "@/lib/addons"

/** Cómo elige el cliente en cada grupo (lo más común; el detalle queda en mínimo y máximo). */
const RULES = [
  { value: "una", label: "Elige 1, obligatorio", min: 1, max: 1 },
  { value: "opcional", label: "Elige 1, opcional", min: 0, max: 1 },
  { value: "varias", label: "Elige varias, opcional", min: 0, max: 20 },
] as const
const ruleOf = (g: AddonGroup) => (g.min >= 1 ? "una" : g.max === 1 ? "opcional" : "varias")

const emptyGroup = (): AddonGroup => ({ id: addonId(), name: "", min: 0, max: 20, options: [{ id: addonId(), name: "", price: 0 }] })

/**
 * Agregados que el cliente elige al pedir: “Sin cebolla”, “Extra queso”, “Pan integral”.
 * Se ven en la tienda online y en las comandas; el precio extra se suma al del producto.
 */
export function AddonsEditor({
  groups,
  onChange,
  currency,
  sources = [],
}: {
  groups: AddonGroup[]
  onChange: (groups: AddonGroup[]) => void
  currency: string
  /** Otros productos que ya tienen agregados, para copiarlos. */
  sources?: { id: string; name: string; addons: AddonGroup[] }[]
}) {
  const [open, setOpen] = React.useState(groups.length > 0)
  const setGroup = (id: string, patch: Partial<AddonGroup>) => onChange(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)))
  const copy = (sourceId: string) => {
    const from = sources.find((s) => s.id === sourceId)
    // Ids nuevos: así cada producto puede cambiar los suyos sin tocar los del otro.
    if (from) onChange([...groups, ...from.addons.map((g) => ({ ...g, id: addonId(), options: g.options.map((o) => ({ ...o, id: addonId() })) }))].slice(0, 8))
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          if (!groups.length) onChange([emptyGroup()])
        }}
        className="-mt-1 flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <Plus className="size-4" />
        Agregados: “sin cebolla”, “extra queso” (opcional)
      </button>
    )
  }

  return (
    <fieldset className="grid gap-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">Agregados</legend>
      <p className="-mt-1 text-xs text-muted-foreground">Tu cliente los elige al pedir en tu tienda online, y tú al anotar una comanda. El precio extra se suma al del producto.</p>
      {groups.map((g, gi) => (
        <div key={g.id} className="grid gap-2 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0">
          <div className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_12rem_auto]">
            <Input
              value={g.name}
              onChange={(e) => setGroup(g.id, { name: e.target.value.slice(0, 40) })}
              placeholder={gi ? "Ej.: Extras" : "Ej.: Punto de la carne"}
              aria-label="Nombre del grupo"
              className="h-10 font-medium"
            />
            <select
              value={ruleOf(g)}
              onChange={(e) => {
                const r = RULES.find((x) => x.value === e.target.value)!
                setGroup(g.id, { min: r.min, max: r.max })
              }}
              aria-label={`Cómo se elige en ${g.name || "este grupo"}`}
              className="col-span-2 h-10 rounded-md border border-input bg-background px-2 text-sm sm:col-span-1 sm:row-start-1 sm:col-start-2"
            >
              {RULES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <Button type="button" variant="ghost" size="icon-sm" className="row-start-1 col-start-2 sm:col-start-3" aria-label={`Quitar el grupo ${g.name}`} onClick={() => onChange(groups.filter((x) => x.id !== g.id))}>
              <X />
            </Button>
          </div>
          <ul className="grid gap-2 pl-3">
            {g.options.map((o) => (
              <li key={o.id} className="grid grid-cols-[1fr_7.5rem_2rem] items-center gap-2">
                <Input
                  value={o.name}
                  onChange={(e) => setGroup(g.id, { options: g.options.map((x) => (x.id === o.id ? { ...x, name: e.target.value.slice(0, 40) } : x)) })}
                  placeholder="Ej.: Sin cebolla"
                  aria-label="Opción"
                  className="h-10"
                />
                <MoneyInput
                  value={o.price}
                  onValueChange={(price) => setGroup(g.id, { options: g.options.map((x) => (x.id === o.id ? { ...x, price } : x)) })}
                  currency={currency}
                  placeholder="Sin costo"
                  aria-label={`Precio extra de ${o.name || "la opción"}`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar ${o.name || "la opción"}`}
                  disabled={g.options.length === 1}
                  onClick={() => setGroup(g.id, { options: g.options.filter((x) => x.id !== o.id) })}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 pl-3">
            {g.options.length < 20 ? (
              <button type="button" className="flex items-center gap-1.5 py-1 text-sm font-medium text-primary hover:underline" onClick={() => setGroup(g.id, { options: [...g.options, { id: addonId(), name: "", price: 0 }] })}>
                <Plus className="size-4" />
                Agregar opción
              </button>
            ) : (
              <span />
            )}
            <span className="text-xs text-muted-foreground">Tu cliente ve: {addonRule({ min: g.min, max: Math.min(g.max, g.options.length) }).toLowerCase()}</span>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
        {groups.length < 8 ? (
          <button type="button" className="flex items-center gap-1.5 py-1 text-sm font-medium text-primary hover:underline" onClick={() => onChange([...groups, emptyGroup()])}>
            <Plus className="size-4" />
            Agregar otro grupo
          </button>
        ) : null}
        {sources.length ? (
          <select value="" onChange={(e) => copy(e.target.value)} aria-label="Copiar los agregados de otro producto" className="h-9 max-w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Copiar los de otro producto…</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    </fieldset>
  )
}

/** Lo que se guarda: sin grupos ni opciones en blanco. */
export function cleanAddons(groups: AddonGroup[]): AddonGroup[] | string {
  const out: AddonGroup[] = []
  for (const g of groups) {
    const options = g.options.map((o) => ({ ...o, name: o.name.trim() })).filter((o) => o.name)
    const name = g.name.trim()
    if (!name && !options.length) continue
    if (!name) return "Ponle nombre a cada grupo de agregados (ej.: “Extras”)."
    if (!options.length) return `Escribe al menos una opción en “${name}”.`
    out.push({ ...g, name, options, max: Math.min(g.max, 20) })
  }
  return out
}
