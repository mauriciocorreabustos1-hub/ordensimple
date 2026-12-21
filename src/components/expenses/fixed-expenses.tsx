"use client"

import * as React from "react"
import { CalendarClock, Loader2, Pencil, Plus } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { ConfirmDelete } from "@/components/app/confirm-delete"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { useSuppliers } from "@/components/app/quick-actions"
import { ExpenseForm, type ExpenseCategoryOption, type ExpenseEdit } from "@/components/expenses/expense-form"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatMoney } from "@/lib/currency"
import { isHonorarium, withoutVatCredit } from "@/lib/income-statement"
import { cn } from "@/lib/utils"
import { deleteFixedExpense, saveFixedExpense, skipFixedExpense } from "@/server/actions/fixed-expenses"

export type FixedRow = {
  id: string
  description: string
  amount: number
  day: number
  automatic: boolean
  hasInvoice: boolean
  categoryId?: string
  categoryName?: string
  supplierName: string
  /** Lo próximo que toca: el mes, la fecha y cómo se lee ("5 de enero"). */
  month: string
  dueKey: string
  dueLabel: string
  /** Ya toca (hoy o antes) y falta que alguien lo confirme. */
  pending: boolean
}

type Shared = { currency: string; timezone: string; categories: ExpenseCategoryOption[]; chargesVat: boolean; chile: boolean }

/** Lo que ya toca pagar y espera que alguien confirme el monto. */
export function PendingFixed({ rows, ...shared }: Shared & { rows: FixedRow[] }) {
  const [confirming, setConfirming] = React.useState<FixedRow | null>(null)
  const [pending, startTransition] = React.useTransition()
  if (!rows.length) return null
  const initial: ExpenseEdit | undefined = confirming
    ? {
        id: confirming.id,
        amount: confirming.amount,
        description: confirming.description,
        categoryId: confirming.categoryId,
        date: confirming.dueKey,
        supplierName: confirming.supplierName,
        hasInvoice: confirming.hasInvoice,
      }
    : undefined
  return (
    <section aria-labelledby="fijos-pendientes" className="rounded-2xl border border-warning/40 bg-warning/5 p-4">
      <h2 id="fijos-pendientes" className="flex items-center gap-2 font-semibold">
        <CalendarClock className="size-4 text-warning" />
        Gastos fijos por confirmar
      </h2>
      <ul className="mt-2 divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 last:pb-0">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{r.description}</span>
              <span className="block text-xs text-muted-foreground">
                Tocaba el {r.dueLabel}, unos {formatMoney(r.amount, shared.currency)}
              </span>
            </span>
            <span className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const x = await skipFixedExpense(r.id)
                    if (x.ok) toast.success(x.message)
                    else toast.error(x.message)
                  })
                }
              >
                Este mes no
              </Button>
              <Button size="sm" onClick={() => setConfirming(r)}>
                Confirmar monto
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <AppModal open={Boolean(confirming)} onOpenChange={(o) => !o && setConfirming(null)} title={confirming?.description ?? "Gasto fijo"} description="Revisa el monto y la fecha en que lo pagaste.">
        {confirming ? <ExpenseForm {...shared} initial={initial} fixed={{ id: confirming.id, month: confirming.month }} onDone={() => setConfirming(null)} /> : null}
      </AppModal>
    </section>
  )
}

/** La lista de gastos que se repiten cada mes. */
export function FixedExpensesCard({ rows, today, ...shared }: Shared & { rows: FixedRow[]; /** Hoy, "AAAA-MM-DD" en la zona del negocio. */ today: string }) {
  const [open, setOpen] = React.useState<FixedRow | "new" | null>(null)
  const money = (n: number) => formatMoney(n, shared.currency)
  const total = rows.reduce((s, r) => s + r.amount, 0)
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Gastos fijos</CardTitle>
        <CardDescription>{rows.length ? `Suman ${money(total)} al mes.` : "Arriendo, internet, sueldos: anótalos una vez y se repiten cada mes."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length ? (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-2 py-2.5 first:pt-0">
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{r.description}</span>
                    <span className="tabular shrink-0 font-medium">{money(r.amount)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{r.pending ? "Por confirmar" : r.automatic ? `Se anota el ${r.dueLabel}` : `Te avisamos el ${r.dueLabel}`}</p>
                </div>
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Editar ${r.description}`} onClick={() => setOpen(r)}>
                  <Pencil />
                </Button>
                <ConfirmDelete title="¿Eliminar este gasto fijo?" description={`“${r.description}” dejará de anotarse cada mes. Los gastos que ya anotaste se mantienen.`} onConfirm={deleteFixedExpense.bind(null, r.id)} />
              </li>
            ))}
          </ul>
        ) : null}
        <Button variant="outline" className="w-full" onClick={() => setOpen("new")}>
          <Plus />
          Agregar gasto fijo
        </Button>
      </CardContent>
      <AppModal open={open !== null} onOpenChange={(o) => !o && setOpen(null)} title={open === "new" ? "Nuevo gasto fijo" : "Editar gasto fijo"}>
        {open ? <FixedForm key={open === "new" ? "new" : open.id} {...shared} today={today} editing={open === "new" ? undefined : open} onDone={() => setOpen(null)} /> : null}
      </AppModal>
    </Card>
  )
}

const NO_CATEGORY = "none"

function FixedForm({ editing, today, onDone, currency, categories, chargesVat }: Shared & { editing?: FixedRow; today: string; onDone: () => void }) {
  const [description, setDescription] = React.useState(editing?.description ?? "")
  const [amount, setAmount] = React.useState(editing?.amount ?? 0)
  const [day, setDay] = React.useState(String(editing?.day ?? 5))
  const [categoryId, setCategoryId] = React.useState(editing?.categoryId ?? NO_CATEGORY)
  const [supplierName, setSupplierName] = React.useState(editing?.supplierName ?? "")
  const [chosen, setAutomatic] = React.useState(editing?.automatic ?? true)
  const [hasInvoice, setHasInvoice] = React.useState(editing?.hasInvoice ?? false)
  // Si el día ya pasó, lo más probable es que el de este mes ya esté anotado.
  const [include, setInclude] = React.useState<boolean | null>(null)
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({})
  const [pending, startTransition] = React.useTransition()
  const suppliers = useSuppliers()

  const dayNumber = Number(day) || 0
  const passed = dayNumber > 0 && dayNumber <= Number(today.slice(8))
  const includeThisMonth = include ?? !passed
  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? ""
  const honorarium = isHonorarium(categoryName)
  const automatic = chosen && !honorarium
  const month = new Intl.DateTimeFormat("es-CL", { month: "long", timeZone: "UTC" }).format(new Date(`${today}T12:00:00Z`))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (description.trim().length < 2) errs.description = "Escribe qué gasto es"
    if (amount <= 0) errs.amount = "Escribe el monto"
    if (dayNumber < 1 || dayNumber > 31) errs.day = "Del 1 al 31"
    setErrors(errs)
    if (Object.keys(errs).length) return
    startTransition(async () => {
      const r = await saveFixedExpense(editing?.id ?? null, {
        description,
        amount,
        day: dayNumber,
        automatic,
        supplierName,
        categoryId: categoryId === NO_CATEGORY ? undefined : categoryId,
        hasInvoice: chargesVat && !withoutVatCredit(categoryName) ? hasInvoice : false,
        ...(editing ? {} : { includeThisMonth }),
      })
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message)
      onDone()
    })
  }

  const option = (on: boolean) => cn("rounded-xl border bg-card p-3 text-left text-sm hover:border-primary/50 disabled:opacity-50", on && "border-primary bg-accent text-accent-foreground ring-1 ring-primary")
  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label="¿Qué gasto es?" htmlFor="ff-desc" error={errors.description}>
        <Input id="ff-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej: Arriendo del local" maxLength={120} className="h-10" autoFocus />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label="Monto al mes" error={errors.amount}>
          <MoneyInput value={amount} onValueChange={setAmount} currency={currency} aria-label="Monto al mes" />
        </Field>
        <Field label="Día del mes" htmlFor="ff-day" error={errors.day}>
          <Input id="ff-day" inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))} className="h-10" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoría">
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger className="data-[size=default]:h-10 w-full" aria-label="Categoría">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value={NO_CATEGORY}>Sin categoría</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Proveedor" htmlFor="ff-supplier" optional>
          <Input id="ff-supplier" list="ff-suppliers" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} maxLength={80} className="h-10" />
          <datalist id="ff-suppliers">
            {suppliers.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
      </div>
      <div className="grid gap-2">
        <p className="text-sm font-medium">¿Siempre es el mismo monto?</p>
        <div role="radiogroup" aria-label="Cómo se anota" className="grid gap-2 sm:grid-cols-2">
          <button type="button" role="radio" aria-checked={automatic} disabled={honorarium} onClick={() => setAutomatic(true)} className={option(automatic)}>
            <span className="block font-medium">Sí, anótalo solo</span>
            <span className="block text-xs text-muted-foreground">Queda anotado ese día, sin que hagas nada.</span>
          </button>
          <button type="button" role="radio" aria-checked={!automatic} onClick={() => setAutomatic(false)} className={option(!automatic)}>
            <span className="block font-medium">Cambia, avísame</span>
            <span className="block text-xs text-muted-foreground">Ese día confirmas cuánto fue. Para luz, agua o gas.</span>
          </button>
        </div>
        {honorarium ? <p className="text-xs text-muted-foreground">Las boletas de honorarios llevan retención, así que se confirman cada mes.</p> : null}
      </div>
      {editing ? null : (
        <Field label={`El de ${month}`}>
          <Select value={includeThisMonth ? "si" : "no"} onValueChange={(v) => setInclude(v === "si")}>
            <SelectTrigger className="data-[size=default]:h-10 w-full" aria-label={`Qué hacer con el gasto de ${month}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="no">Ya lo anoté: parte el próximo mes</SelectItem>
              <SelectItem value="si">Falta anotarlo: inclúyelo</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}
      {chargesVat && !withoutVatCredit(categoryName) ? (
        <label htmlFor="ff-invoice" className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox id="ff-invoice" checked={hasInvoice} onCheckedChange={(v) => setHasInvoice(v === true)} className="mt-0.5" />
          <span>
            Llega con factura con IVA a nombre del negocio
            <span className="block text-xs text-muted-foreground">Su IVA se descuenta del que tienes que pagar.</span>
          </span>
        </label>
      ) : null}
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar gasto fijo
      </Button>
    </form>
  )
}
