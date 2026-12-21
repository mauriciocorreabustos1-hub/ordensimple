"use client"

import * as React from "react"
import { Loader2, Plus, Shapes, Undo2, X } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { ProductPicker, type PickProduct } from "@/components/app/product-picker"
import { QuantityInput } from "@/components/app/quantity-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { formatMoney, formatPercent } from "@/lib/currency"
import { transform } from "@/lib/transformation"
import { formatQuantity, SALE_UNIT_INFO, saleUnitOf } from "@/lib/units"
import { createTransformation, undoTransformation } from "@/server/actions/transformations"

type Row = { key: number; productId: string; quantity: number }

/** Convertir un producto en otros: despiece de carne, porcionado, envasado a granel. */
export function TransformDialog({ products, currency, canCost }: { products: PickProduct[]; currency: string; /** Puede ver y cambiar costos. */ canCost: boolean }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="outline" size="lg" className="h-10 px-4" onClick={() => setOpen(true)}>
        <Shapes />
        Transformar
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Transformar un producto" description="Para despiece, porcionado o envasado: baja el stock de lo que usas, sube el de lo que obtienes y calcula la merma.">
        {open ? <TransformForm products={products} currency={currency} canCost={canCost} onDone={() => setOpen(false)} /> : null}
      </AppModal>
    </>
  )
}

function TransformForm({ products, currency, canCost, onDone }: { products: PickProduct[]; currency: string; canCost: boolean; onDone: () => void }) {
  const [sourceId, setSourceId] = React.useState("")
  const [quantity, setQuantity] = React.useState(0)
  const [waste, setWaste] = React.useState(0)
  const [rows, setRows] = React.useState<Row[]>([{ key: 0, productId: "", quantity: 0 }])
  const [note, setNote] = React.useState("")
  const [updateCosts, setUpdateCosts] = React.useState(true)
  const [pending, startTransition] = React.useTransition()
  const byId = new Map(products.map((p) => [p.id, p]))
  const source = byId.get(sourceId)
  const picked = rows.map((r) => ({ ...r, product: byId.get(r.productId) })).filter((r) => r.product && r.quantity > 0)
  const unit = saleUnitOf(source?.saleUnit)
  // Si todo está en la misma medida, la merma sale de la resta; si no, se pregunta.
  const calculated = unit !== "u" && picked.every((r) => saleUnitOf(r.product!.saleUnit) === unit)
  const result =
    source && quantity > 0 && picked.length
      ? transform(
          { quantity, unit, unitCost: source.cost ?? 0 },
          picked.map((r) => ({ quantity: r.quantity, unit: r.product!.saleUnit, price: r.product!.price })),
          waste,
        )
      : null
  const used = [sourceId, ...rows.map((r) => r.productId)].filter(Boolean)
  const setRow = (key: number, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!source) return void toast.error("Elige de la lista el producto que usaste")
    if (quantity <= 0) return void toast.error("Ingresa cuánto usaste")
    if (quantity > source.stock) return void toast.error(`Tienes ${formatQuantity(Math.max(0, source.stock), source.saleUnit)} de ${source.name}.`)
    if (rows.some((r) => !r.productId || r.quantity <= 0)) return void toast.error("Elige el producto y la cantidad de cada línea")
    if (result && !result.ok) return void toast.error(result.message)
    startTransition(async () => {
      const r = await createTransformation({
        sourceId,
        quantity,
        waste: calculated ? 0 : waste,
        note,
        updateCosts,
        outputs: picked.map((p) => ({ productId: p.productId, quantity: p.quantity })),
      })
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message ?? "Guardado")
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <Field label="¿Qué usaste?" hint={source ? `Tienes ${formatQuantity(Math.max(0, source.stock), source.saleUnit)}.` : "Por ejemplo, un cuarto de vacuno o un saco de harina."}>
          <ProductPicker products={products} value={sourceId} onPick={(p) => setSourceId(p?.id ?? "")} label="Producto que usaste" exclude={used} />
        </Field>
        <Field label="¿Cuánto?" htmlFor="tr-qty">
          <QuantityInput key={unit} id="tr-qty" unit={unit} value={quantity} onValueChange={setQuantity} />
        </Field>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">¿Qué obtuviste?</legend>
        {rows.map((r) => {
          const p = byId.get(r.productId)
          return (
            <div key={r.key} className="grid grid-cols-[1fr_6.5rem_2rem] items-center gap-2">
              <ProductPicker products={products} value={r.productId} onPick={(x) => setRow(r.key, { productId: x?.id ?? "" })} label="Producto obtenido" exclude={used} />
              <QuantityInput
                key={p?.saleUnit ?? "u"}
                unit={p?.saleUnit}
                value={r.quantity}
                onValueChange={(n) => setRow(r.key, { quantity: n })}
                aria-label={`Cantidad de ${p?.name ?? "lo obtenido"}`}
              />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Quitar línea" disabled={rows.length === 1} onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}>
                <X />
              </Button>
            </div>
          )
        })}
        <button
          type="button"
          className="flex items-center gap-1.5 justify-self-start py-1 text-sm font-medium text-primary hover:underline"
          onClick={() => setRows((l) => [...l, { key: Math.max(...l.map((x) => x.key)) + 1, productId: "", quantity: 0 }])}
        >
          <Plus className="size-4" />
          Agregar otro producto obtenido
        </button>
        <p className="text-xs text-muted-foreground">Cada corte o porción tiene que estar creado en Productos, con su precio de venta.</p>
      </fieldset>

      {source && picked.length && !calculated ? (
        <Field label="Merma" htmlFor="tr-waste" optional hint={`Lo que se perdió, en ${unit === "u" ? "unidades" : `${SALE_UNIT_INFO[unit].per}s`} de ${source.name}.`}>
          <QuantityInput key={`w-${unit}`} id="tr-waste" unit={unit} value={waste} onValueChange={setWaste} />
        </Field>
      ) : null}

      {result?.ok ? (
        <div className="space-y-3 rounded-xl border bg-muted/40 p-4 text-sm" aria-live="polite">
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <dt className="text-muted-foreground">Aprovechaste</dt>
              <dd className="tabular text-lg font-semibold">{formatPercent(result.yieldRatio, 1)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Merma</dt>
              <dd className="tabular text-lg font-semibold">{result.waste ? formatQuantity(result.waste, unit) : "Sin merma"}</dd>
            </div>
            {canCost && result.cost ? (
              <div>
                <dt className="text-muted-foreground">Costo de lo usado</dt>
                <dd className="tabular text-lg font-semibold">{formatMoney(result.cost, currency)}</dd>
              </div>
            ) : null}
          </dl>
          {canCost && result.cost ? (
            <ul className="divide-y border-t">
              {picked.map((r, i) => {
                const loses = r.product!.price > 0 && result.unitCosts[i] >= r.product!.price
                return (
                  <li key={r.key} className="flex justify-between gap-3 py-2 last:pb-0">
                    <span className="min-w-0 truncate">{r.product!.name}</span>
                    <span className={`tabular shrink-0 ${loses ? "text-danger" : ""}`}>
                      cuesta {formatMoney(result.unitCosts[i], currency)} por {SALE_UNIT_INFO[saleUnitOf(r.product!.saleUnit)].per}
                      {loses ? ", más que su precio" : ""}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : null}
        </div>
      ) : result ? (
        <p className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">
          {result.message}
        </p>
      ) : null}

      {canCost && source?.cost ? (
        <label htmlFor="tr-costs" className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox id="tr-costs" checked={updateCosts} onCheckedChange={(v) => setUpdateCosts(v === true)} className="mt-0.5" />
          <span>
            Actualizar el costo de lo obtenido
            <span className="block text-xs text-muted-foreground">
              Se reparte según el precio de venta de cada uno, con la merma incluida, y se promedia con el stock que ya tenías.
            </span>
          </span>
        </label>
      ) : null}
      <Field label="Nota" htmlFor="tr-note" optional>
        <Input id="tr-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="h-10" />
      </Field>
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar transformación
      </Button>
    </form>
  )
}

export function UndoTransformButton({ id, name }: { id: string; name: string }) {
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-muted-foreground"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`¿Deshacer la transformación de ${name}? El stock y los costos vuelven a como estaban.`)) return
        startTransition(async () => {
          const r = await undoTransformation(id)
          if (r.ok) toast.success(r.message ?? "Listo")
          else toast.error(r.message)
        })
      }}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Undo2 />}
      Deshacer
    </Button>
  )
}
