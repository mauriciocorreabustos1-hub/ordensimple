"use client"

import * as React from "react"
import { Check, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { formatMoney } from "@/lib/currency"
import { toDateKey } from "@/lib/dates"
import { createPayable, deletePayable, markPayablePaid } from "@/server/actions/payables"

/** "Agregar pago pendiente": una factura o deuda con un proveedor y su fecha de vencimiento. */
export function PayableDialog({
  currency,
  timezone,
  suppliers,
  chargesVat = false,
}: {
  currency: string
  timezone: string
  suppliers: string[]
  /** El negocio declara IVA: se pregunta si es factura y su fecha. */
  chargesVat?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [description, setDescription] = React.useState("")
  const [supplierName, setSupplierName] = React.useState("")
  const [amount, setAmount] = React.useState(0)
  const [dueDate, setDueDate] = React.useState(() => toDateKey(new Date(), timezone))
  const [hasInvoice, setHasInvoice] = React.useState(true)
  const [invoiceDate, setInvoiceDate] = React.useState(() => toDateKey(new Date(), timezone))
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({})
  const [pending, startTransition] = React.useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await createPayable({ description, supplierName, amount, dueDate, hasInvoice: chargesVat && hasInvoice, invoiceDate: chargesVat && hasInvoice ? invoiceDate : undefined })
      if (!r.ok) {
        setErrors(Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, v]) => [k, v?.[0]])))
        return void toast.error(r.message)
      }
      toast.success(r.message ?? "Guardado")
      setOpen(false)
      setDescription("")
      setSupplierName("")
      setAmount(0)
      setHasInvoice(true)
      setInvoiceDate(toDateKey(new Date(), timezone))
      setErrors({})
    })
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus />
        Agregar pago pendiente
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Pago pendiente a proveedor" description="Te avisamos por correo el día antes y el día que vence.">
        <form onSubmit={submit} className="grid gap-4">
          <Field label="¿Qué tienes que pagar?" htmlFor="pay-desc" error={errors.description}>
            <Input id="pay-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej: Factura de bebidas" maxLength={120} className="h-10" />
          </Field>
          <Field label="Proveedor" htmlFor="pay-supplier" optional>
            <Input id="pay-supplier" list="payable-suppliers" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} maxLength={80} className="h-10" />
            <datalist id="payable-suppliers">
              {suppliers.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto" error={errors.amount}>
              <MoneyInput value={amount} onValueChange={setAmount} currency={currency} aria-label="Monto a pagar" />
            </Field>
            <Field label="Vence el" htmlFor="pay-due" error={errors.dueDate}>
              <Input id="pay-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10" />
            </Field>
          </div>
          {chargesVat ? (
            <div className="grid gap-3 rounded-xl border p-3">
              <label htmlFor="pay-invoice" className="flex cursor-pointer items-start gap-3 text-sm">
                <Checkbox id="pay-invoice" checked={hasInvoice} onCheckedChange={(v) => setHasInvoice(v === true)} className="mt-0.5" />
                <span className="space-y-0.5">
                  <span className="block font-medium">Es una factura con IVA a nombre del negocio</span>
                  <span className="block text-xs text-muted-foreground">
                    Su IVA se descuenta en el mes de la factura, aunque la pagues después.
                  </span>
                </span>
              </label>
              {hasInvoice ? (
                <Field label="Fecha de la factura" htmlFor="pay-invoice-date" error={errors.invoiceDate}>
                  <Input id="pay-invoice-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="h-10" />
                </Field>
              ) : null}
            </div>
          ) : null}
          <Button type="submit" size="lg" className="h-11" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Guardar pago pendiente
          </Button>
        </form>
      </AppModal>
    </>
  )
}

/** Botones de cada pago pendiente: anotar un pago, completo o abono (queda como gasto), o borrar. */
export function PayableActions({ id, label, amount, paid, currency, timezone, payOnly = false }: { /** Sin el botón de borrar. */ payOnly?: boolean; id: string; label: string; /** Lo que falta pagar. */ amount: number; /** Lo ya abonado. */ paid: number; currency: string; timezone: string }) {
  const [pending, startTransition] = React.useTransition()
  const [open, setOpen] = React.useState(false)
  const [value, setValue] = React.useState(amount)
  const today = toDateKey(new Date(), timezone)
  const [date, setDate] = React.useState(today)
  const [error, setError] = React.useState("")

  function pay(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (value <= 0) return setError("Ingresa cuánto pagaste")
    startTransition(async () => {
      // Pagado hoy: sin fecha, para que quede la hora exacta.
      const r = await markPayablePaid(id, { amount: value, date: date === today ? undefined : date })
      if (!r.ok) return setError(r.message)
      toast.success(r.message ?? "Pagado")
      setOpen(false)
    })
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => {
          setValue(amount)
          setDate(today)
          setError("")
          setOpen(true)
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Check />}
        Pagar
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Anotar pago" description={`${label}: debes ${formatMoney(amount, currency)}.`}>
        <form onSubmit={pay} className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="¿Cuánto pagaste?" hint="Si pagas una parte, el resto queda pendiente.">
              <MoneyInput value={value} onValueChange={setValue} currency={currency} aria-label="Monto pagado" />
            </Field>
            <Field label="¿Cuándo?" htmlFor={`paid-${id}`}>
              <Input id={`paid-${id}`} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="h-10" required />
            </Field>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="h-11" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {value > 0 && value < amount ? "Anotar abono" : "Anotar pago completo"}
          </Button>
        </form>
      </AppModal>
      {payOnly ? null : (
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground"
        aria-label={`Borrar ${label}`}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`¿Borrar "${label}"? ${paid ? "Lo que ya abonaste sigue en Gastos." : "No se registra ningún gasto."}`)) return
          startTransition(async () => {
            const r = await deletePayable(id)
            if (r.ok) toast.success(r.message ?? "Borrado")
            else toast.error(r.message)
          })
        }}
      >
        <Trash2 />
      </Button>
      )}
    </div>
  )
}
