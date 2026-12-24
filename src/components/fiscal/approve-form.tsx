"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { ChoiceChips } from "@/components/app/choice-chips"
import { Field } from "@/components/app/field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { formatMoney, formatNumber } from "@/lib/currency"
import { cn } from "@/lib/utils"
import type { ApproveInput } from "@/lib/fiscal-input"
import { approveFiscalDocument } from "@/server/actions/fiscal"

type Mode = ApproveInput["mode"]
export type ApproveItem = { id: string; description: string; quantity: number; unit: string | null; lineCost: number; applied: boolean; productId: string | null; factor: number; sure: boolean; why: string | null; /** Lo que costó la última vez, si todavía no tiene producto. */ last: { cost: number; date: string } | null }
export type ApproveProduct = { id: string; name: string; cost: number; stock: number; trackStock: boolean }
export type ApproveOption = { kind: "expense" | "payable" | "sale"; id: string; text: string; date: string; amount: number }
type Row = { productId: string | null; text: string; factor: string; stock: boolean; cost: boolean }

const SELECT = "h-10 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
const KIND = { expense: "Gasto", payable: "Pago pendiente", sale: "Venta" }

/** La decisión: cómo se anota el documento y, línea por línea, qué cambia en el inventario. Nada se aplica sin marcarlo. */
export function ApproveForm({
  id,
  purchase,
  credit,
  debit,
  arrivals,
  lastCosts,
  items,
  products,
  suppliers,
  supplierId,
  partyName,
  options,
  discount,
  categories,
  today,
  issueDate,
  dueDate,
  blocked,
  linked,
}: {
  id: string
  purchase: boolean
  credit: boolean
  debit: boolean
  /** Lo que ya entró al stock por esas fechas, por producto. */
  arrivals: Record<string, { quantity: number; date: string }>
  /** Lo que costó cada producto la última vez con este proveedor. */
  lastCosts: Record<string, { cost: number; date: string }>
  items: ApproveItem[]
  products: ApproveProduct[]
  suppliers: { id: string; name: string }[]
  supplierId: string | null
  partyName: string
  options: ApproveOption[]
  discount: { payableId: string; debt: number } | null
  categories: { id: string; name: string }[]
  today: string
  issueDate: string
  dueDate: string
  /** Hay algo por corregir: se puede mirar, pero no aprobar. */
  blocked: boolean
  linked: boolean
}) {
  const router = useRouter()
  const listId = React.useId()
  const byId = new Map(products.map((p) => [p.id, p]))
  const first = options[0]
  const [mode, setMode] = React.useState<Mode>(linked ? "NONE" : first ? "LINK" : discount ? "DISCOUNT" : !purchase ? "NONE" : dueDate > today && !credit ? "PENDING" : "PAID")
  const [linkId, setLinkId] = React.useState(first?.id ?? "")
  const [supplier, setSupplier] = React.useState(supplierId ?? "")
  const [category, setCategory] = React.useState("")
  const [paidOn, setPaidOn] = React.useState(issueDate <= today ? issueDate : today)
  const [due, setDue] = React.useState(dueDate)
  const [isNew, setIsNew] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({})
  const [pending, start] = React.useTransition()
  const [rows, setRows] = React.useState<Record<string, Row>>(() =>
    Object.fromEntries(
      items.map((i) => {
        const p = i.productId ? byId.get(i.productId) : undefined
        // Si la compra ya estaba anotada, lo más probable es que el stock también: no se marca solo.
        return [i.id, { productId: p?.id ?? null, text: p?.name ?? "", factor: String(i.factor).replace(".", ","), stock: Boolean(p?.trackStock && i.sure && !first && !credit && !arrivals[p.id]), cost: false }]
      }),
    ),
  )
  const repeated = Boolean(first && (mode === "PAID" || mode === "PENDING"))
  const put = (key: string, change: Partial<Row>) => setRows((s) => ({ ...s, [key]: { ...s[key], ...change } }))
  const factorOf = (r: Row) => Number(r.factor.replace(",", "."))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const open = items.filter((i) => !i.applied)
    const wrong = open.find((i) => rows[i.id].text.trim() && !rows[i.id].productId)
    if (wrong) return void toast.error(`Elige de la lista el producto de “${wrong.description}”, o deja el campo vacío.`)
    if (open.some((i) => rows[i.id].productId && !(factorOf(rows[i.id]) >= 0.001))) return void toast.error("Revisa las unidades por bulto.")
    const option = options.find((o) => o.id === linkId)
    start(async () => {
      const r = await approveFiscalDocument(id, {
        mode,
        ...(mode === "LINK" ? { linkId: option?.id, linkKind: option?.kind } : mode === "DISCOUNT" ? { linkId: discount?.payableId } : {}),
        isNew: repeated && isNew,
        supplierId: supplier || undefined,
        categoryId: mode === "PAID" ? category || undefined : undefined,
        paidOn: mode === "PAID" ? paidOn : undefined,
        dueDate: mode === "PENDING" ? due || undefined : undefined,
        items: purchase ? open.map((i) => ({ id: i.id, productId: rows[i.id].productId, factor: rows[i.id].productId ? factorOf(rows[i.id]) : 1, stock: rows[i.id].stock, cost: rows[i.id].cost })) : [],
      })
      setErrors(r.ok ? {} : Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, m]) => [k, m?.[0]])))
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message)
      router.refresh()
    })
  }

  const modes: { value: Mode; label: string; description: string }[] = linked
    ? [{ value: "NONE", label: "Mantener su vínculo", description: "Ya está unido a lo que tenías anotado." }]
    : [
        ...(options.length ? [{ value: "LINK" as const, label: "Ya lo tenía anotado", description: "Se vincula, sin crear otro." }] : []),
        ...(discount ? [{ value: "DISCOUNT" as const, label: debit ? "Sumarla a lo que debo" : "Restarla de lo que debo", description: `De esa factura debes ${formatMoney(discount.debt)}.` }] : []),
        ...(purchase ? [{ value: "PAID" as const, label: credit ? "Me devolvieron el dinero" : "Ya la pagué", description: credit ? "Se anota restando en Gastos." : "Se anota en Gastos." }] : []),
        ...(purchase && !credit ? [{ value: "PENDING" as const, label: "La pago después", description: "Queda en pagos pendientes." }] : []),
        { value: "NONE" as const, label: "Solo archivar", description: purchase ? "No crea ningún gasto." : "Tus ventas no cambian." },
      ]
  const willMove = items.filter((i) => !i.applied && rows[i.id].productId && (rows[i.id].stock || rows[i.id].cost)).length

  return (
    <form onSubmit={submit} className="space-y-6">
      {purchase && items.length ? (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Productos</h2>
            <p className="text-sm text-muted-foreground">Elige a qué producto corresponde cada línea y marca lo que quieras cambiar. Lo que no marques queda igual.</p>
          </div>
          <datalist id={listId}>
            {products.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
          <ul className="divide-y rounded-2xl border bg-card">
            {items.map((i) => {
              const r = rows[i.id]
              const p = r.productId ? byId.get(r.productId) : undefined
              const units = i.quantity * (factorOf(r) || 0)
              const unitCost = units > 0 ? Math.round(i.lineCost / units) : 0
              const last = p ? lastCosts[p.id] : i.last
              const arrived = p ? arrivals[p.id] : undefined
              return (
                <li key={i.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-6">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{i.description}</p>
                    <p className="tabular text-sm text-muted-foreground">
                      {formatNumber(i.quantity, 3)} {i.unit ?? "un."} por {formatMoney(i.lineCost)} con impuestos
                    </p>
                    {last && unitCost > 0 ? (
                      <p className={cn("tabular text-sm text-muted-foreground", unitCost > last.cost * 1.005 && "text-danger")}>
                        {formatMoney(unitCost)} por unidad. El {last.date} costó {formatMoney(last.cost)}.
                      </p>
                    ) : null}
                  </div>
                  {i.applied ? (
                    <p className="flex items-center gap-1.5 text-sm text-success">
                      <Check className="size-4" />
                      Ya se aplicó{p ? ` en ${p.name}` : ""}
                    </p>
                  ) : (
                    <div className="min-w-0 space-y-2.5">
                        <Input
                          list={listId}
                          value={r.text}
                          placeholder="Sin producto"
                          aria-label={`Producto de ${i.description}`}
                          className="h-10"
                          onChange={(e) => {
                            const text = e.target.value
                            const found = products.find((x) => x.name.toLowerCase() === text.trim().toLowerCase())
                            put(i.id, { text, productId: found?.id ?? null, ...(found ? {} : { stock: false, cost: false }) })
                          }}
                        />
                      {p ? (
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                          <label className="flex items-center gap-2">
                            Trae
                            <Input inputMode="decimal" value={r.factor} onChange={(e) => put(i.id, { factor: e.target.value })} className="tabular h-9 w-16 text-right" />
                            por {i.unit?.toLowerCase() ?? "unidad"}
                          </label>
                          {p.trackStock ? (
                            <label className="flex items-center gap-2">
                              <Checkbox checked={r.stock} onCheckedChange={(c) => put(i.id, { stock: c === true })} />
                              <span className="tabular">
                                {credit ? "Sacar" : "Sumar"} {formatNumber(units, 3)} (tienes {formatNumber(p.stock, 3)})
                              </span>
                            </label>
                          ) : null}
                          {!credit && unitCost > 0 && unitCost !== p.cost ? (
                            <label className="flex items-center gap-2">
                              <Checkbox checked={r.cost} onCheckedChange={(c) => put(i.id, { cost: c === true })} />
                              <span className="tabular">
                                Costo de {formatMoney(p.cost)} a {formatMoney(unitCost)}
                              </span>
                            </label>
                          ) : null}
                          {arrived ? <span className="w-full text-danger">Ya entraron {formatNumber(arrived.quantity, 3)} a tu stock, la última vez el {arrived.date}. Súmalo solo si es otra entrega.</span> : null}
                          {i.why && r.productId === i.productId ? <span className="text-muted-foreground">{i.why}</span> : null}
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-muted-foreground">Si la factura dice 2 cajas de 12 unidades, escribe que trae 12 por caja. El producto y la cantidad se recuerdan para la próxima factura de este proveedor.</p>
        </section>
      ) : null}

      <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
        <h2 className="text-lg font-semibold">{purchase ? "¿Cómo lo anotamos?" : "¿A qué venta corresponde?"}</h2>
        <ChoiceChips name="Cómo se anota" value={mode} onChange={setMode} options={modes} />
        {mode === "LINK" ? (
          <Field label="Corresponde a" htmlFor="a-link" hint={purchase ? "Quedará con el IVA de este documento." : undefined}>
            <select id="a-link" value={linkId} onChange={(e) => setLinkId(e.target.value)} className={SELECT}>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {KIND[o.kind]}: {o.text}, {o.date}, {formatMoney(o.amount)}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {purchase ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Proveedor" htmlFor="a-supplier">
              <select id="a-supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} className={SELECT}>
                <option value="">{partyName ? `Crear a ${partyName}` : "Crear uno nuevo"}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            {mode === "PAID" ? (
              <>
                <Field label={credit ? "Fecha en que lo devolvieron" : "Fecha del pago"} htmlFor="a-paid" error={errors.paidOn}>
                  <Input id="a-paid" type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className="h-10" />
                </Field>
                <Field label="Categoría" htmlFor="a-category">
                  <select id="a-category" value={category} onChange={(e) => setCategory(e.target.value)} className={SELECT}>
                    <option value="">Compras a proveedores</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            ) : null}
            {mode === "PENDING" ? (
              <Field label="Hay que pagar hasta" htmlFor="a-due" error={errors.dueDate}>
                <Input id="a-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-10" />
              </Field>
            ) : null}
          </div>
        ) : null}
        {repeated ? (
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={isNew} onCheckedChange={(c) => setIsNew(c === true)} className="mt-0.5" />
            <span>
              Es otra compra. Ya tienes anotado “{first.text}” del {first.date} por el mismo monto.
            </span>
          </label>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" size="lg" className="h-11 px-6 text-base" disabled={pending || blocked || (repeated && !isNew)}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Aprobar
          </Button>
          <p className="text-sm text-muted-foreground">
            {blocked ? "Corrige los datos marcados para poder aprobar." : willMove ? `${willMove === 1 ? "Cambia 1 producto" : `Cambia ${willMove} productos`}.` : purchase && items.length ? "No cambia ningún producto." : ""}
          </p>
        </div>
      </section>
    </form>
  )
}
