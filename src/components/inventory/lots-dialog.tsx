"use client"

import * as React from "react"
import { CalendarClock, Loader2, Pencil, Plus } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { ConfirmDelete } from "@/components/app/confirm-delete"
import { Field } from "@/components/app/field"
import { QuantityInput } from "@/components/app/quantity-input"
import { MovementDialog, type MovementProduct } from "@/components/inventory/movement-dialog"
import { ExpiryBadge } from "@/components/recipes/recipes-board"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { undatedQuantity } from "@/lib/lots"
import { formatQuantity } from "@/lib/units"
import { dateStock, deleteLot, updateLot } from "@/server/actions/lots"

type Lot = NonNullable<MovementProduct["lots"]>[number]

/** Las fechas de vencimiento del stock de un producto: cuánto queda de cada lote. */
export function LotsDialog({ product, singleDate, today, allowWaste }: { product: MovementProduct; /** Fecha única del producto, si no usa lotes. */ singleDate: string | null; today: string; allowWaste: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [form, setForm] = React.useState<Lot | "new" | null>(null)
  const lots = product.lots ?? []
  const free = undatedQuantity(product.stock, lots)
  const next = lots.length ? lots[0].date : product.stock > 0 ? singleDate : null
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={`Vencimientos de ${product.name}`}>
        <CalendarClock />
        {next ? <ExpiryBadge expiresAt={next} today={today} /> : "Fechas"}
      </Button>
      <AppModal
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          setForm(null)
        }}
        title={`Vencimientos de ${product.name}`}
        description="Al vender, se descuenta primero lo que no tiene fecha y después lo que vence antes."
        noAutoFocus
      >
        {form ? (
          <LotForm key={form === "new" ? "new" : form.id} product={product} free={free} lot={form === "new" ? null : form} onDone={() => setForm(null)} />
        ) : (
          <div className="grid gap-4">
            <ul className="divide-y rounded-xl border">
              {lots.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 p-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium">{formatQuantity(l.remaining, product.saleUnit)}</p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <ExpiryBadge expiresAt={l.date} today={today} />
                      {l.code ? `Lote ${l.code}` : null}
                    </p>
                  </div>
                  {allowWaste ? <MovementDialog products={[product]} defaultProductId={product.id} defaultLotId={l.id} defaultType="WASTE" compact label="Botar" /> : null}
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Corregir la fecha o el lote" onClick={() => setForm(l)}>
                    <Pencil />
                  </Button>
                  <ConfirmDelete title="¿Quitar esta fecha?" description="El stock no cambia: esa parte solo queda sin vencimiento anotado." label="Quitar" onConfirm={deleteLot.bind(null, l.id)} />
                </li>
              ))}
              {free > 0 ? (
                <li className="p-3">
                  <p className="text-sm font-medium">{formatQuantity(free, product.saleUnit)}</p>
                  <p className="text-xs text-muted-foreground">{!lots.length && next ? <ExpiryBadge expiresAt={next} today={today} /> : "Sin fecha anotada"}</p>
                </li>
              ) : null}
              {!lots.length && free <= 0 ? <li className="p-3 text-sm text-muted-foreground">No queda stock. Al registrar una entrada puedes anotar cuándo vence.</li> : null}
            </ul>
            {free > 0 ? (
              <Button variant="outline" onClick={() => setForm("new")}>
                <Plus />
                Anotar cuándo vence una parte
              </Button>
            ) : null}
          </div>
        )}
      </AppModal>
    </>
  )
}

function LotForm({ product, free, lot, onDone }: { product: MovementProduct; free: number; lot: Lot | null; onDone: () => void }) {
  const [quantity, setQuantity] = React.useState(free)
  const [expiresAt, setExpiresAt] = React.useState(lot?.date ?? "")
  const [code, setCode] = React.useState(lot?.code ?? "")
  const [pending, startTransition] = React.useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!expiresAt) return void toast.error("Indica cuándo vence")
    if (!lot && quantity <= 0) return void toast.error("Ingresa la cantidad")
    startTransition(async () => {
      const r = lot ? await updateLot(lot.id, { expiresAt, code }) : await dateStock(product.id, { quantity, expiresAt, code })
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message)
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {lot ? (
        <p className="text-sm text-muted-foreground">Quedan {formatQuantity(lot.remaining, product.saleUnit)} de este lote.</p>
      ) : (
        <Field label="¿Cuánto vence ese día?" htmlFor="lot-qty" hint={`Tienes ${formatQuantity(free, product.saleUnit)} sin fecha.`}>
          <QuantityInput id="lot-qty" unit={product.saleUnit} value={quantity} onValueChange={setQuantity} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Vence el" htmlFor="lot-date">
          <Input id="lot-date" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-10" />
        </Field>
        <Field label="N° de lote" htmlFor="lot-code" optional>
          <Input id="lot-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} className="h-10" />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="h-11" onClick={onDone}>
          Volver
        </Button>
        <Button type="submit" className="h-11 flex-1" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Guardar
        </Button>
      </div>
    </form>
  )
}
