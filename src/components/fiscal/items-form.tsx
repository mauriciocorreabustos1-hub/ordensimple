"use client"

import * as React from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/currency"
import { saveFiscalItems } from "@/server/actions/fiscal"

export type ItemValues = { description: string; quantity: number; amount: number; exempt: boolean }
type Row = Omit<ItemValues, "quantity"> & { key: number; quantity: string }
const EMPTY = { description: "", quantity: "1", amount: 0, exempt: false }

/** Anotar los productos de una factura que llegó sin su detalle, para llevarlos al inventario. */
export function ItemsForm({ id, initial, net }: { id: string; initial: ItemValues[]; /** Neto más exento: lo que deberían sumar. */ net: number }) {
  const next = React.useRef(initial.length)
  const [open, setOpen] = React.useState(false)
  const [rows, setRows] = React.useState<Row[]>(() => (initial.length ? initial.map((i, key) => ({ ...i, key, quantity: String(i.quantity).replace(".", ",") })) : [{ ...EMPTY, key: 0 }]))
  const [pending, start] = React.useTransition()
  const put = (key: number, change: Partial<Row>) => setRows((s) => s.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const sum = rows.reduce((s, r) => s + r.amount, 0)

  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        {initial.length ? null : <Plus />}
        {initial.length ? "Corregir productos" : "Anotar sus productos"}
      </Button>
    )
  return (
    <form
      className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault()
        const items = rows.filter((r) => r.description.trim() || r.amount).map(({ description, quantity, amount, exempt }) => ({ description, quantity: Number(quantity.replace(",", ".")), amount, exempt }))
        start(async () => {
          const r = await saveFiscalItems(id, items)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }}
    >
      <div>
        <h2 className="text-lg font-semibold">Productos de la factura</h2>
        <p className="text-sm text-muted-foreground">Cópialos como aparecen, con el monto de cada línea sin IVA.</p>
      </div>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_9rem_auto_auto]">
            <Input value={r.description} onChange={(e) => put(r.key, { description: e.target.value })} placeholder="Producto" aria-label="Producto" maxLength={200} className="h-10 max-sm:col-span-3" />
            <Input inputMode="decimal" value={r.quantity} onChange={(e) => put(r.key, { quantity: e.target.value })} aria-label="Cantidad" title="Cantidad" className="h-10 text-right" />
            <MoneyInput value={r.amount} onValueChange={(amount) => put(r.key, { amount })} aria-label="Monto de la línea" />
            <Button type="button" variant="ghost" size="icon" aria-label="Quitar línea" className="text-muted-foreground sm:order-last" onClick={() => setRows((s) => s.filter((x) => x.key !== r.key))}>
              <Trash2 />
            </Button>
            <label className="flex items-center gap-2 text-sm max-sm:col-span-3">
              <Checkbox checked={r.exempt} onCheckedChange={(c) => put(r.key, { exempt: c === true })} />
              Exento
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button type="button" variant="ghost" disabled={rows.length >= 100} onClick={() => setRows((s) => [...s, { ...EMPTY, key: ++next.current }])}>
          <Plus />
          Otra línea
        </Button>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Guardar productos
        </Button>
        <p className="tabular text-sm text-muted-foreground" role="status">
          Suman {formatMoney(sum)}
          {sum === net ? ", calza" : ` de ${formatMoney(net)}`}
        </p>
      </div>
    </form>
  )
}
