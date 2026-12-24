"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Field } from "@/components/app/field"
import { Button } from "@/components/ui/button"
import { NO_VAT } from "@/lib/fiscal"
import { saveFiscalVat } from "@/server/actions/fiscal"

const SELECT = "h-10 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:text-sm dark:bg-input/30"

/** En qué mes se declara la compra y si se descuenta su IVA. */
export function VatForm({ id, period, periods, locked, noVat, canCredit }: { id: string; period: string; periods: { value: string; label: string }[]; /** El mes lo fija el registro del SII. */ locked: boolean; noVat: string | null; canCredit: boolean }) {
  const [v, setV] = React.useState({ period, noVat: noVat ?? "" })
  const [pending, start] = React.useTransition()
  const changed = v.period !== period || v.noVat !== (noVat ?? "")
  return (
    <form
      className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveFiscalVat(id, { period: v.period, noVat: v.noVat || null })
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }}
    >
      <Field label="Se declara en" htmlFor="v-period">
        <select id="v-period" value={v.period} disabled={locked} onChange={(e) => setV((s) => ({ ...s, period: e.target.value }))} className={SELECT}>
          {periods.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      {canCredit ? (
        <Field label="Su IVA" htmlFor="v-credit">
          <select id="v-credit" value={v.noVat} onChange={(e) => setV((s) => ({ ...s, noVat: e.target.value }))} className={SELECT}>
            <option value="">Se descuenta</option>
            <optgroup label="No se descuenta">
              {Object.entries(NO_VAT).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      ) : (
        <span />
      )}
      <Button type="submit" variant="outline" className="h-10" disabled={pending || !changed}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar
      </Button>
    </form>
  )
}
