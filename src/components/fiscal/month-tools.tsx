"use client"

import * as React from "react"
import { Link2, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { reconcileFiscalMonth, saveReceipts } from "@/server/actions/fiscal"

export function ReconcileButton({ month }: { month: string }) {
  const [pending, start] = React.useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await reconcileFiscalMonth(month)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Link2 />}
      Vincular lo que calza
    </Button>
  )
}

/** Total de boletas del mes, que el SII entrega solo como resumen. */
export function ReceiptsForm({ month, receipts, receiptsExempt }: { month: string; receipts: number; receiptsExempt: number }) {
  const [v, setV] = React.useState({ receipts, receiptsExempt })
  const [pending, start] = React.useTransition()
  const changed = v.receipts !== receipts || v.receiptsExempt !== receiptsExempt
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveReceipts({ month, ...v })
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }}
    >
      <Field label="Boletas del mes, con IVA">
        <MoneyInput value={v.receipts} onValueChange={(n) => setV((s) => ({ ...s, receipts: n }))} aria-label="Boletas del mes, con IVA" />
      </Field>
      <Field label="Boletas exentas">
        <MoneyInput value={v.receiptsExempt} onValueChange={(n) => setV((s) => ({ ...s, receiptsExempt: n }))} aria-label="Boletas exentas del mes" />
      </Field>
      <Button type="submit" variant="outline" className="h-10" disabled={pending || !changed}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar
      </Button>
    </form>
  )
}
