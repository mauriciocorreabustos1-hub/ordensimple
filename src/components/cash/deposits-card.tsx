"use client"

import * as React from "react"
import { Landmark, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/currency"
import { DEPOSIT_CHANNELS, type DepositChannel, type reconcileDeposits } from "@/lib/deposits"
import { cn } from "@/lib/utils"
import { createDeposit, deleteDeposit } from "@/server/actions/deposits"

type Rows = ReturnType<typeof reconcileDeposits>

/** ¿Llegó al banco todo lo que cobraste? Lo cobrado por cada medio contra los depósitos que anotas. */
export function DepositsCard({ rows, deposits, currency, defaultDate, today }: { rows: Rows; deposits: { id: string; label: string; amount: number; when: string; note: string | null }[]; currency: string; defaultDate: string; today: string }) {
  const [open, setOpen] = React.useState(false)
  const [channel, setChannel] = React.useState<DepositChannel>("CARD")
  const [amount, setAmount] = React.useState(0)
  const [date, setDate] = React.useState(defaultDate)
  const [note, setNote] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const money = (n: number) => formatMoney(n, currency)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (amount <= 0) return void toast.error("Ingresa cuánto llegó")
    startTransition(async () => {
      const r = await createDeposit({ channel, amount, date, note })
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message ?? "Anotado")
      setOpen(false)
      setAmount(0)
      setNote("")
    })
  }

  return (
    <section aria-labelledby="depositos" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="depositos" className="flex items-center gap-2 font-semibold">
            <Landmark className="size-4 text-primary" aria-hidden />
            ¿Llegó al banco todo lo que cobraste?
          </h2>
          <p className="text-sm text-muted-foreground">Anota los depósitos de tu máquina y tus transferencias para ver si falta algo.</p>
        </div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Plus />
          Anotar depósito
        </Button>
      </div>
      {rows.length ? (
        <ul className="divide-y text-sm">
          {rows.map((r) => (
            <li key={r.channel} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <span className="min-w-0 flex-1 basis-56">
                <span className="font-medium">{r.label}</span>
                <span className="block text-xs text-muted-foreground">
                  Cobraste {money(r.gross)}
                  {r.fee ? `, menos ${money(r.fee)} de comisión` : ""}. Llegaron {money(r.received)}.
                </span>
              </span>
              <span className={cn("tabular font-semibold", r.missing > 0 ? "text-warning" : "text-success")}>
                {r.missing > 0 ? `Falta ${money(r.missing)}` : r.missing < 0 ? `Llegó ${money(-r.missing)} de más` : "Todo llegó"}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Este mes no cobraste con tarjeta ni transferencia.</p>
      )}
      {deposits.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-primary">Ver los {deposits.length === 1 ? "depósitos anotados" : `${deposits.length} depósitos anotados`}</summary>
          <ul className="mt-2 divide-y rounded-xl border">
            {deposits.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {d.label}, {d.when}
                  {d.note ? <span className="text-muted-foreground"> ({d.note})</span> : null}
                </span>
                <span className="tabular font-medium">{money(d.amount)}</span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={`Borrar depósito de ${money(d.amount)}`}
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm(`¿Borrar el depósito de ${money(d.amount)}?`)) return
                    startTransition(async () => {
                      const r = await deleteDeposit(d.id)
                      if (r.ok) toast.success(r.message ?? "Borrado")
                      else toast.error(r.message)
                    })
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="text-xs text-muted-foreground">Los depósitos solo sirven para comparar: no suman ventas ni ingresos. Lo cobrado los últimos días del mes puede llegar al mes siguiente.</p>

      <AppModal open={open} onOpenChange={setOpen} title="Anotar depósito" description="Lo que de verdad llegó a tu cuenta.">
        <form onSubmit={submit} className="grid gap-4">
          <Field label="¿De qué?">
            <div role="radiogroup" aria-label="De qué" className="flex flex-wrap gap-2">
              {DEPOSIT_CHANNELS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={channel === c.value}
                  onClick={() => setChannel(c.value)}
                  className={cn("h-10 rounded-lg border px-3 text-sm font-medium transition-colors hover:border-primary/50", channel === c.value && "border-primary bg-accent text-accent-foreground ring-1 ring-primary")}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto">
              <MoneyInput value={amount} onValueChange={setAmount} currency={currency} aria-label="Monto del depósito" />
            </Field>
            <Field label="Fecha" htmlFor="dep-date">
              <Input id="dep-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="h-10" required />
            </Field>
          </div>
          <Field label="Nota" htmlFor="dep-note" optional>
            <Input id="dep-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} className="h-10" />
          </Field>
          <Button type="submit" size="lg" className="h-11" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Guardar depósito
          </Button>
        </form>
      </AppModal>
    </section>
  )
}
