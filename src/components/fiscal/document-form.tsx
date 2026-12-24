"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { ChoiceChips } from "@/components/app/choice-chips"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/currency"
import { DOC_TYPES, splitTotal } from "@/lib/fiscal"
import type { FiscalDocInput } from "@/lib/fiscal-input"
import { updateFiscalDocument } from "@/server/actions/fiscal"

export type DocValues = Omit<FiscalDocInput, "type"> & { type: number | null }
const TYPES = [33, 34, 39, 41, 46, 56, 61, 30, 60]

/** Corregir los datos leídos de una imagen, comparándolos con el documento. */
export function DocumentForm({ id, initial }: { id: string; initial: DocValues }) {
  const [v, setV] = React.useState(initial)
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({})
  const [pending, start] = React.useTransition()
  const set = <K extends keyof DocValues>(k: K, value: DocValues[K]) => setV((s) => ({ ...s, [k]: value }))
  const sum = v.net + v.exempt + v.vat + v.otherTax
  const off = v.total > 0 && Math.abs(sum - v.total) > 1

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (v.type === null) return setErrors({ type: "Elige el tipo" })
    const type = v.type
    start(async () => {
      const r = await updateFiscalDocument(id, { ...v, type })
      setErrors(r.ok ? {} : Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, m]) => [k, m?.[0]])))
      if (r.ok) toast.success(r.message)
      else toast.error(r.message)
    })
  }
  const money = (k: "net" | "exempt" | "vat" | "otherTax" | "total", label: string) => (
    <Field label={label} error={errors[k]}>
      <MoneyInput value={v[k]} onValueChange={(n) => set(k, n)} aria-label={label} />
    </Field>
  )

  return (
    <form onSubmit={submit} className="grid gap-4">
      <ChoiceChips
        name="¿Qué es?"
        value={v.direction}
        onChange={(d) => set("direction", d)}
        options={[
          { value: "PURCHASE", label: "Lo recibí (compra)" },
          { value: "SALE", label: "Lo emití (venta)" },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo" htmlFor="d-type" error={errors.type}>
          <select id="d-type" value={v.type ?? ""} onChange={(e) => set("type", e.target.value ? Number(e.target.value) : null)} className="h-10 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30">
            <option value="">Elige</option>
            {[...new Set([...TYPES, ...(initial.type ? [initial.type] : [])])].map((t) => (
              <option key={t} value={t}>
                {DOC_TYPES[t].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Folio" htmlFor="d-folio" error={errors.folio}>
          <Input id="d-folio" inputMode="numeric" value={v.folio} onChange={(e) => set("folio", e.target.value)} maxLength={10} className="h-10" />
        </Field>
        <Field label={v.direction === "PURCHASE" ? "RUT del proveedor" : "RUT del cliente"} htmlFor="d-rut" error={errors.partyRut} optional={v.direction === "SALE"}>
          <Input id="d-rut" value={v.partyRut ?? ""} onChange={(e) => set("partyRut", e.target.value)} maxLength={20} className="h-10" />
        </Field>
        <Field label="Razón social" htmlFor="d-name" error={errors.partyName} optional>
          <Input id="d-name" value={v.partyName ?? ""} onChange={(e) => set("partyName", e.target.value)} maxLength={100} className="h-10" />
        </Field>
        <Field label="Fecha de emisión" htmlFor="d-date" error={errors.date}>
          <Input id="d-date" type="date" value={v.date} onChange={(e) => set("date", e.target.value)} className="h-10" />
        </Field>
        <Field label="Vencimiento" htmlFor="d-due" error={errors.dueDate} optional>
          <Input id="d-due" type="date" value={v.dueDate ?? ""} onChange={(e) => set("dueDate", e.target.value)} className="h-10" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {money("total", "Total")}
        {money("net", "Neto")}
        {money("vat", "IVA")}
        {money("exempt", "Exento")}
        {money("otherTax", "Otros impuestos")}
      </div>
      {off ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-danger" role="status">
          Las partes suman {formatMoney(sum)}, no {formatMoney(v.total)}.
          <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setV((s) => ({ ...s, ...(s.type && DOC_TYPES[s.type]?.exemptOnly ? { net: 0, vat: 0, otherTax: 0, exempt: s.total } : (({ net, vat }) => ({ net, vat, exempt: 0, otherTax: 0 }))(splitTotal(s.total))) }))}>
            Calcular desde el total
          </button>
        </p>
      ) : null}
      <Button type="submit" variant="outline" size="lg" className="h-11 w-fit px-6" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar datos
      </Button>
    </form>
  )
}
