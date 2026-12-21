"use client"

import * as React from "react"
import { Plus, X } from "lucide-react"
import { Field } from "@/components/app/field"
import { ProductPicker, type PickProduct } from "@/components/app/product-picker"
import { QuantityInput } from "@/components/app/quantity-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/currency"
import type { SaleUnit } from "@/lib/units"

export type ComboLine = { key: number; productId: string; quantity: number }
export type VariantLine = { key: number; name: string; stock: number }
export type PriceHistoryRow = { id: string; when: string; text: string }

const nextKey = (list: { key: number }[]) => Math.max(-1, ...list.map((l) => l.key)) + 1

/** Lo que trae un combo. Al venderlo se descuenta el stock de cada producto. */
export function ComboEditor({ lines, onChange, products, currency }: { lines: ComboLine[]; onChange: (lines: ComboLine[]) => void; products: PickProduct[]; currency: string }) {
  const byId = new Map(products.map((p) => [p.id, p]))
  const cost = lines.reduce((s, l) => s + (byId.get(l.productId)?.cost ?? 0) * l.quantity, 0)
  const separate = lines.reduce((s, l) => s + (byId.get(l.productId)?.price ?? 0) * l.quantity, 0)
  const used = lines.map((l) => l.productId).filter(Boolean)
  const set = (key: number, patch: Partial<ComboLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  return (
    <fieldset className="grid gap-2 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">¿Qué trae el combo?</legend>
      {lines.map((l) => {
        const p = byId.get(l.productId)
        return (
          <div key={l.key} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2">
            <ProductPicker products={products} value={l.productId} onPick={(x) => set(l.key, { productId: x?.id ?? "" })} label="Producto del combo" exclude={used} />
            <QuantityInput key={p?.saleUnit ?? "u"} unit={p?.saleUnit} value={l.quantity} onValueChange={(quantity) => set(l.key, { quantity })} aria-label={`Cantidad de ${p?.name ?? "producto"}`} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Quitar ${p?.name ?? "producto"} del combo`} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
              <X />
            </Button>
          </div>
        )
      })}
      <button type="button" className="flex items-center gap-1.5 justify-self-start py-1 text-sm font-medium text-primary hover:underline" onClick={() => onChange([...lines, { key: nextKey(lines), productId: "", quantity: 1 }])}>
        <Plus className="size-4" />
        Agregar producto
      </button>
      {cost || separate ? (
        <p className="text-sm text-muted-foreground">
          Te cuesta <strong className="tabular font-medium text-foreground">{formatMoney(Math.round(cost), currency)}</strong>. Por separado se vende a{" "}
          <span className="tabular">{formatMoney(Math.round(separate), currency)}</span>.
        </p>
      ) : null}
    </fieldset>
  )
}

/** Tallas, colores o sabores: se crea un producto por cada una, con su propio stock. */
export function VariantEditor({ lines, onChange, unit, trackStock }: { lines: VariantLine[]; onChange: (lines: VariantLine[]) => void; unit: SaleUnit; trackStock: boolean }) {
  const set = (key: number, patch: Partial<VariantLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  return (
    <fieldset className="grid gap-2 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">Variantes</legend>
      <div className="grid grid-cols-[1fr_7rem_2rem] gap-2 text-xs text-muted-foreground" aria-hidden>
        <span>Talla, color o sabor</span>
        {trackStock ? <span>Stock</span> : <span />}
      </div>
      {lines.map((l) => (
        <div key={l.key} className="grid grid-cols-[1fr_7rem_2rem] items-center gap-2">
          <Input value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} placeholder="Ej: M, Azul, Chocolate" maxLength={40} className="h-10" aria-label="Nombre de la variante" />
          {trackStock ? <QuantityInput key={unit} unit={unit} value={l.stock} onValueChange={(stock) => set(l.key, { stock })} aria-label={`Stock de ${l.name || "la variante"}`} /> : <span />}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Quitar ${l.name || "variante"}`} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
            <X />
          </Button>
        </div>
      ))}
      <button type="button" className="flex items-center gap-1.5 justify-self-start py-1 text-sm font-medium text-primary hover:underline" onClick={() => onChange([...lines, { key: nextKey(lines), name: "", stock: 0 }])}>
        <Plus className="size-4" />
        Agregar variante
      </button>
      <p className="text-xs text-muted-foreground">Se crea un producto por cada una, con el mismo costo y precio. Después puedes darle su propio código a cada una.</p>
    </fieldset>
  )
}

export function PriceHistory({ rows }: { rows: PriceHistoryRow[] }) {
  if (!rows.length) return null
  return (
    <Field label="Cambios de costo y precio">
      <ul className="divide-y rounded-xl border text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
            <span className="tabular">{r.text}</span>
            <span className="text-xs text-muted-foreground">{r.when}</span>
          </li>
        ))}
      </ul>
    </Field>
  )
}
