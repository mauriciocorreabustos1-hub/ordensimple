"use client"

import * as React from "react"
import { Ban, Check, ClipboardList, Loader2, MessageCircle, PackageCheck, Pencil, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { ProductPicker, type PickProduct } from "@/components/app/product-picker"
import { QuantityInput } from "@/components/app/quantity-input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/currency"
import { addDays, toDateKey } from "@/lib/dates"
import { formatQuantity, lineTotal, roundQuantity } from "@/lib/units"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"
import type { ActionResult } from "@/server/actions/result"
import { receivePurchaseOrder, savePurchaseOrder, setOrderStatus } from "@/server/actions/purchase-orders"

export type OrderView = {
  id: string
  number: number
  status: "DRAFT" | "SENT" | "PARTIAL" | "RECEIVED" | "CANCELLED"
  supplier: string
  phone: string | null
  note: string
  /** AAAA-MM-DD o vacío. */
  expectedAt: string
  /** Para mostrar: "3 de enero". */
  expectedLabel: string | null
  late: boolean
  total: number
  items: { id: string; productId: string | null; description: string; unit: string; quantity: number; received: number; unitCost: number }[]
}

export type NewLine = { productId?: string; description: string; quantity: number; unitCost: number }
type Line = NewLine & { key: number }

const STATUS = {
  DRAFT: { label: "Borrador", className: "" },
  SENT: { label: "Enviado", className: "border-primary/30 bg-primary/10" },
  PARTIAL: { label: "Llegó una parte", className: "border-warning/40 bg-warning/15" },
  RECEIVED: { label: "Recibido", className: "" },
  CANCELLED: { label: "Anulado", className: "text-muted-foreground" },
} as const

type Shared = { products: PickProduct[]; suppliers: string[]; currency: string }

/** Botón que abre un pedido nuevo (vacío o con lo que conviene reponer) o uno que se está editando. */
export function OrderDialog({ products, suppliers, currency, order, initial, label = "Nuevo pedido" }: Shared & { order?: OrderView; initial?: NewLine[]; label?: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      {order ? (
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <Pencil />
          Editar
        </Button>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          {initial ? <ClipboardList /> : <Plus />}
          {label}
        </Button>
      )}
      <AppModal
        open={open}
        onOpenChange={setOpen}
        title={order ? `Pedido N° ${order.number}` : "Pedido a proveedor"}
        description="Al recibirlo sube el stock, se actualizan los costos y queda anotada la compra."
        className="sm:max-w-2xl"
      >
        {open ? <OrderForm products={products} suppliers={suppliers} currency={currency} order={order} initial={initial} onDone={() => setOpen(false)} /> : null}
      </AppModal>
    </>
  )
}

function OrderForm({ products, suppliers, currency, order, initial, onDone }: Shared & { order?: OrderView; initial?: NewLine[]; onDone: () => void }) {
  const [supplierName, setSupplierName] = React.useState(order?.supplier ?? "")
  const [expectedAt, setExpectedAt] = React.useState(order?.expectedAt ?? "")
  const [note, setNote] = React.useState(order?.note ?? "")
  const [lines, setLines] = React.useState<Line[]>(() => {
    const start: NewLine[] = order
      ? order.items.map((i) => ({ productId: i.productId ?? undefined, description: i.description, quantity: i.quantity, unitCost: i.unitCost }))
      : (initial ?? [])
    return (start.length ? start : [{ description: "", quantity: 0, unitCost: 0 }]).map((l, key) => ({ ...l, key }))
  })
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const listId = React.useId()
  const byId = new Map(products.map((p) => [p.id, p]))
  const setLine = (key: number, patch: Partial<Line>) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const filled = lines.filter((l) => l.description.trim())
  const total = filled.reduce((s, l) => s + lineTotal(l.quantity, l.unitCost), 0)
  const used = lines.flatMap((x) => (x.productId ? [x.productId] : []))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    startTransition(async () => {
      const items = filled.map(({ productId, description, quantity, unitCost }) => ({ productId, description, quantity, unitCost }))
      const r = await savePurchaseOrder({ supplierName, expectedAt, note, items }, order?.id)
      if (!r.ok) return setError(r.message)
      toast.success(r.message ?? "Guardado")
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Proveedor" htmlFor="po-supplier">
          <Input id="po-supplier" list={listId} value={supplierName} onChange={(e) => setSupplierName(e.target.value)} maxLength={80} className="h-10" autoComplete="off" required />
          <datalist id={listId}>
            {suppliers.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="¿Cuándo debería llegar?" htmlFor="po-date" optional>
          <Input id="po-date" type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} className="h-10" />
        </Field>
      </div>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">¿Qué le pides?</legend>
        <div className="grid grid-cols-[1fr_7rem_8.5rem_2rem] gap-2 text-xs text-muted-foreground max-sm:hidden" aria-hidden>
          <span>Producto</span>
          <span>Cantidad</span>
          <span>Costo de cada uno</span>
        </div>
        <ul className="grid gap-3">
          {lines.map((l) => {
            const unit = l.productId ? byId.get(l.productId)?.saleUnit : undefined
            const name = l.description || "producto"
            return (
              <li key={l.key} className="grid grid-cols-2 items-center gap-2 max-sm:rounded-xl max-sm:border max-sm:p-3 sm:grid-cols-[1fr_7rem_8.5rem_2rem]">
                <div className="flex items-center gap-1 max-sm:col-span-2 sm:contents">
                  <div className="min-w-0 flex-1">
                    <ProductPicker
                      products={products}
                      value={l.productId ?? ""}
                      text={l.description}
                      exclude={used}
                      onPick={(p) => (p ? setLine(l.key, { productId: p.id, description: p.name, unitCost: p.cost ?? 0 }) : setLine(l.key, { productId: undefined }))}
                      onText={(description) => setLine(l.key, { productId: undefined, description })}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="sm:order-last"
                    aria-label={`Quitar ${name}`}
                    disabled={lines.length === 1}
                    onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))}
                  >
                    <X />
                  </Button>
                </div>
                <QuantityInput key={unit ?? "u"} unit={unit} value={l.quantity} onValueChange={(quantity) => setLine(l.key, { quantity })} aria-label={`Cantidad de ${name}`} />
                <MoneyInput value={l.unitCost} onValueChange={(unitCost) => setLine(l.key, { unitCost })} currency={currency} aria-label={`Costo de ${name}`} />
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="flex items-center gap-1.5 py-1 text-sm font-medium text-primary hover:underline"
            onClick={() => setLines((l) => [...l, { key: Math.max(...l.map((x) => x.key)) + 1, description: "", quantity: 0, unitCost: 0 }])}
          >
            <Plus className="size-4" />
            Agregar producto
          </button>
          <p className="text-sm">
            Total aproximado: <strong className="tabular">{formatMoney(total, currency)}</strong>
          </p>
        </div>
      </fieldset>
      <Field label="Nota para el proveedor" htmlFor="po-note" optional>
        <Input id="po-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="h-10" />
      </Field>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar pedido
      </Button>
    </form>
  )
}

/** Un pedido con lo que falta por hacer: mandarlo, recibirlo o darlo por terminado. */
export function OrderItem({
  order,
  products,
  suppliers,
  currency,
  timezone,
  chargesVat,
  businessName,
}: Shared & { order: OrderView; timezone: string; chargesVat: boolean; businessName: string }) {
  const [pending, startTransition] = React.useTransition()
  const run = (fn: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const r = await fn()
      if (r.ok) toast.success(r.message ?? "Listo")
      else toast.error(r.message)
    })
  const untouched = order.status === "DRAFT" || order.status === "SENT"
  const open = untouched || order.status === "PARTIAL"
  const text = [
    `Hola${order.supplier ? ` ${order.supplier}` : ""}, te escribo de ${businessName}. Quiero hacer este pedido (N° ${order.number}):`,
    ...order.items.map((i) => `• ${formatQuantity(i.quantity, i.unit)} de ${i.description}`),
    ...(order.expectedLabel ? [`Lo necesito para el ${order.expectedLabel}.`] : []),
    ...(order.note ? [order.note] : []),
    "¿Me confirmas precio y entrega? ¡Gracias!",
  ].join("\n")

  return (
    <li className="space-y-3 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium">
            N° {order.number}, {order.supplier || "sin proveedor"}
          </p>
          <p className="text-xs text-pretty text-muted-foreground">
            {order.items
              .slice(0, 3)
              .map((i) => `${formatQuantity(i.quantity, i.unit)} de ${i.description}`)
              .join(", ")}
            {order.items.length > 3 ? ` y ${order.items.length - 3} más` : ""}
          </p>
          {open && order.expectedLabel ? (
            <p className={cn("text-xs", order.late ? "text-danger" : "text-muted-foreground")}>
              {order.late ? "Debía llegar" : "Llega"} el {order.expectedLabel}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={STATUS[order.status].className}>
            {STATUS[order.status].label}
          </Badge>
          <span className="tabular font-semibold">{formatMoney(order.total, currency)}</span>
        </div>
      </div>
      {open ? (
        <div className="flex flex-wrap items-center gap-1">
          <ReceiveDialog order={order} currency={currency} timezone={timezone} chargesVat={chargesVat} />
          {untouched ? (
            <Button size="sm" variant="outline" asChild>
              <a
                href={whatsappLink(order.phone, text)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (order.status === "DRAFT") run(() => setOrderStatus(order.id, "SENT"))
                }}
              >
                <MessageCircle />
                Pedir por WhatsApp
              </a>
            </Button>
          ) : null}
          {order.status === "DRAFT" ? (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setOrderStatus(order.id, "SENT"))}>
              <Check />
              Ya lo pedí
            </Button>
          ) : null}
          {untouched ? (
            <>
              <OrderDialog products={products} suppliers={suppliers} currency={currency} order={order} />
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                disabled={pending}
                onClick={() => {
                  if (window.confirm(`¿Anular el pedido N° ${order.number}?`)) run(() => setOrderStatus(order.id, "CANCELLED"))
                }}
              >
                <Ban />
                Anular
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`¿Dar por terminado el pedido N° ${order.number}? Lo que falta ya no se espera.`)) run(() => setOrderStatus(order.id, "RECEIVED"))
              }}
            >
              <Check />
              No llegará el resto
            </Button>
          )}
        </div>
      ) : null}
    </li>
  )
}

function ReceiveDialog({ order, currency, timezone, chargesVat }: { order: OrderView; currency: string; timezone: string; chargesVat: boolean }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PackageCheck />
        Recibir
      </Button>
      <AppModal
        open={open}
        onOpenChange={setOpen}
        title={`Recibir pedido N° ${order.number}`}
        description="Revisa lo que llegó y cuánto te costó. Si llegó solo una parte, anótala: el resto queda pendiente."
        className="sm:max-w-xl"
      >
        {open ? <ReceiveForm order={order} currency={currency} timezone={timezone} chargesVat={chargesVat} onDone={() => setOpen(false)} /> : null}
      </AppModal>
    </>
  )
}

const PAYMENTS = [
  { value: "PENDING", label: "Lo pago después" },
  { value: "PAID", label: "Ya lo pagué" },
  { value: "NONE", label: "Ya lo anoté aparte" },
] as const

function ReceiveForm({ order, currency, timezone, chargesVat, onDone }: { order: OrderView; currency: string; timezone: string; chargesVat: boolean; onDone: () => void }) {
  const [items, setItems] = React.useState(() =>
    order.items.map((i) => {
      const left = roundQuantity(Math.max(0, i.quantity - i.received), i.unit)
      return { ...i, left, now: left, dated: false, expiresAt: "", lotCode: "" }
    }),
  )
  const [payment, setPayment] = React.useState<(typeof PAYMENTS)[number]["value"]>("PENDING")
  const [dueDate, setDueDate] = React.useState(() => toDateKey(addDays(new Date(), 30, timezone), timezone))
  const [hasInvoice, setHasInvoice] = React.useState(chargesVat)
  const [invoiceDate, setInvoiceDate] = React.useState(() => toDateKey(new Date(), timezone))
  const [updateCosts, setUpdateCosts] = React.useState(true)
  const [close, setClose] = React.useState(false)
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const total = items.reduce((s, i) => s + lineTotal(i.now, i.unitCost), 0)
  const missing = items.some((i) => i.now + 1e-9 < i.left)
  const set = (id: string, patch: { now?: number; unitCost?: number; dated?: boolean; expiresAt?: string; lotCode?: string }) => setItems((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    startTransition(async () => {
      const invoiced = chargesVat && hasInvoice && payment !== "NONE"
      const r = await receivePurchaseOrder(order.id, {
        items: items.map((i) => ({ id: i.id, received: i.now, unitCost: i.unitCost, ...(i.dated && i.expiresAt ? { expiresAt: i.expiresAt, lotCode: i.lotCode } : {}) })),
        updateCosts,
        close: close && missing,
        payment,
        dueDate: payment === "PENDING" ? dueDate : undefined,
        hasInvoice: invoiced,
        invoiceDate: invoiced ? invoiceDate : undefined,
      })
      if (!r.ok) return setError(r.message)
      toast.success(r.message ?? "Recibido")
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <ul className="divide-y rounded-xl border">
        {items.map((i) => (
          <li key={i.id} className="grid grid-cols-2 items-center gap-2 p-3 text-sm sm:grid-cols-[1fr_7rem_8.5rem]">
            <div className="min-w-0 max-sm:col-span-2">
              <p className="truncate font-medium">{i.description}</p>
              <p className="text-xs text-muted-foreground">
                Pediste {formatQuantity(i.quantity, i.unit)}
                {i.received > 0 ? `, ya llegaron ${formatQuantity(i.received, i.unit)}` : ""}
              </p>
            </div>
            <QuantityInput unit={i.unit} value={i.now} onValueChange={(now) => set(i.id, { now })} aria-label={`Cuánto llegó de ${i.description}`} />
            <MoneyInput value={i.unitCost} onValueChange={(unitCost) => set(i.id, { unitCost })} currency={currency} aria-label={`Costo de ${i.description}`} />
            {i.productId && i.now > 0 ? (
              i.dated ? (
                <div className="col-span-full grid grid-cols-2 gap-2">
                  <Field label="Vence el" htmlFor={`rc-exp-${i.id}`}>
                    <Input id={`rc-exp-${i.id}`} type="date" value={i.expiresAt} onChange={(e) => set(i.id, { expiresAt: e.target.value })} className="h-10" />
                  </Field>
                  <Field label="N° de lote" htmlFor={`rc-lot-${i.id}`} optional>
                    <Input id={`rc-lot-${i.id}`} value={i.lotCode} onChange={(e) => set(i.id, { lotCode: e.target.value })} maxLength={40} className="h-10" />
                  </Field>
                </div>
              ) : (
                <button type="button" onClick={() => set(i.id, { dated: true })} className="col-span-full justify-self-start text-xs font-medium text-primary hover:underline">
                  Anotar cuándo vence
                </button>
              )
            ) : null}
          </li>
        ))}
        <li className="flex justify-between gap-3 p-3 text-sm font-semibold">
          <span>Total de lo que llegó</span>
          <span className="tabular">{formatMoney(total, currency)}</span>
        </li>
      </ul>
      {missing ? (
        <label htmlFor="rc-close" className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox id="rc-close" checked={close} onCheckedChange={(v) => setClose(v === true)} className="mt-0.5" />
          <span>
            Lo que falta no va a llegar
            <span className="block text-xs text-muted-foreground">Si no lo marcas, el pedido sigue abierto esperando el resto.</span>
          </span>
        </label>
      ) : null}
      <Field label="¿Cómo lo pagas?">
        <div role="radiogroup" aria-label="Cómo lo pagas" className="flex flex-wrap gap-2">
          {PAYMENTS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={payment === p.value}
              onClick={() => setPayment(p.value)}
              className={cn(
                "h-10 rounded-lg border px-3 text-sm font-medium transition-colors hover:border-primary/50",
                payment === p.value && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </Field>
      {payment === "PENDING" ? (
        <Field label="¿Hasta cuándo tienes para pagar?" htmlFor="rc-due">
          <Input id="rc-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10" required />
        </Field>
      ) : null}
      {chargesVat && payment !== "NONE" ? (
        <div className="grid gap-3 rounded-xl border p-3">
          <label htmlFor="rc-invoice" className="flex cursor-pointer items-start gap-3 text-sm">
            <Checkbox id="rc-invoice" checked={hasInvoice} onCheckedChange={(v) => setHasInvoice(v === true)} className="mt-0.5" />
            <span>
              Viene con factura a nombre del negocio
              <span className="block text-xs text-muted-foreground">Su IVA se descuenta en el mes de la factura.</span>
            </span>
          </label>
          {hasInvoice ? (
            <Field label="Fecha de la factura" htmlFor="rc-invoice-date">
              <Input id="rc-invoice-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="h-10" />
            </Field>
          ) : null}
        </div>
      ) : null}
      <label htmlFor="rc-costs" className="flex cursor-pointer items-start gap-3 text-sm">
        <Checkbox id="rc-costs" checked={updateCosts} onCheckedChange={(v) => setUpdateCosts(v === true)} className="mt-0.5" />
        <span>
          Usar estos costos en mis productos
          <span className="block text-xs text-muted-foreground">Así ves tu ganancia con el costo nuevo. El anterior queda en el historial.</span>
        </span>
      </label>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Confirmar lo que llegó
      </Button>
    </form>
  )
}
