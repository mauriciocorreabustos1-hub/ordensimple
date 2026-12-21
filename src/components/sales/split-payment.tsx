"use client"

import { Plus, X } from "lucide-react"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { PaymentMethod } from "@/generated/prisma/enums"
import { PAYMENT_LABEL, PAYMENT_METHODS } from "@/lib/constants"
import { formatMoney } from "@/lib/currency"
import { MAX_PARTS, splitSum, type SplitPart } from "@/lib/split-payment"

/** Dividir el pago: cuánto se pagó de otra forma. Lo que falta va con el medio principal (o al fiado). */
export function SplitPayment({
  total,
  main,
  value,
  onChange,
  currency,
}: {
  total: number
  main: PaymentMethod
  value: SplitPart[]
  onChange: (parts: SplitPart[]) => void
  currency: string
}) {
  const free = PAYMENT_METHODS.map((m) => m.value).filter((m) => m !== "FIADO" && m !== main && !value.some((p) => p.method === m))
  const add = () => onChange([...value, { method: free[0], amount: 0 }])
  const set = (index: number, patch: Partial<SplitPart>) => onChange(value.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  const fiado = main === "FIADO"
  const rest = total - splitSum(value)

  if (!value.length) {
    return (
      <button type="button" onClick={add} className="-mt-2 flex w-fit items-center gap-1.5 py-1 text-sm font-medium text-primary hover:underline">
        <Plus className="size-4" />
        {fiado ? "Pagó una parte ahora" : "Dividir el pago"}
      </button>
    )
  }

  return (
    <div className="-mt-1 grid gap-3 rounded-xl border p-3" role="group" aria-label="Pago dividido">
      <p className="text-sm font-medium">{fiado ? "¿Cuánto pagó ahora?" : "¿Cuánto pagó de otra forma?"}</p>
      {value.map((p, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
          <Select value={p.method} onValueChange={(m) => set(i, { method: m as PaymentMethod })}>
            <SelectTrigger className="h-10 w-full bg-background" aria-label="Medio de pago de esta parte">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {[p.method, ...free].map((m) => (
                <SelectItem key={m} value={m}>
                  {PAYMENT_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <MoneyInput value={p.amount} onValueChange={(amount) => set(i, { amount })} currency={currency} aria-label={`Monto en ${PAYMENT_LABEL[p.method]}`} autoFocus={i === value.length - 1 && !p.amount} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Quitar esta parte" onClick={() => onChange(value.filter((_, x) => x !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {value.length < MAX_PARTS && free.length ? (
          <button type="button" onClick={add} className="flex items-center gap-1.5 font-medium text-primary hover:underline">
            <Plus className="size-4" />
            Otra parte
          </button>
        ) : (
          <span />
        )}
        <p aria-live="polite" className={rest > 0 || !total ? undefined : "text-destructive"}>
          {rest > 0 || !total ? (
            <>
              {fiado ? "Queda debiendo" : `El resto en ${PAYMENT_LABEL[main]}`}: <span className="tabular font-semibold">{formatMoney(Math.max(0, rest), currency)}</span>
            </>
          ) : (
            "Las partes cubren todo el total: elige ese medio arriba o baja un monto."
          )}
        </p>
      </div>
    </div>
  )
}
