"use client"

import * as React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { Explainer } from "@/components/app/explainer"
import { MiniStat, ResultBox } from "@/components/tools/tool-shell"
import { formatMoney } from "@/lib/currency"
import { cardFee, chargeToReceive } from "@/lib/public-calculators"

/** Comisión de la máquina de tarjetas: cuánto te descuentan de un pago y cuánto te llega. La tasa la escribe cada uno. */
export function CardFeeCalculator() {
  const [amount, setAmount] = React.useState(20_000)
  const [rateText, setRateText] = React.useState("2,5")
  const [feeHasVat, setFeeHasVat] = React.useState(true)
  const rate = Math.min(15, Math.max(0, Number(rateText.replace(",", ".")) || 0))
  const r = cardFee(amount, rate, feeHasVat)
  const charge = chargeToReceive(amount, rate, feeHasVat)
  const money = (n: number) => formatMoney(n, "CLP")
  const pct = (n: number) => `${n.toLocaleString("es-CL", { maximumFractionDigits: 2 })} %`

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardContent className="grid gap-5">
          <Field label="Monto del pago con tarjeta" hint="Lo que el cliente paga con débito o crédito.">
            <MoneyInput value={amount} onValueChange={setAmount} currency="CLP" aria-label="Monto del pago" autoFocus />
          </Field>
          <Field label="Comisión de tu máquina (%)" htmlFor="cf-rate" hint="Revisa tu contrato o el detalle de tus abonos: cambia según el proveedor, el plan y si es débito o crédito.">
            <div className="relative w-32">
              <input
                id="cf-rate"
                inputMode="decimal"
                value={rateText}
                onChange={(e) => setRateText(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5))}
                className="h-10 w-full rounded-lg border border-input bg-transparent px-3 pr-8 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
          </Field>
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox checked={feeHasVat} onCheckedChange={(v) => setFeeHasVat(v === true)} className="mt-0.5" />
            <span>
              La comisión lleva IVA
              <span className="block text-xs text-muted-foreground">En Chile la comisión es un servicio y normalmente se le suma el 19 % de IVA.</span>
            </span>
          </label>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <ResultBox label="Te llega" value={money(r.received)} sub={`Te descuentan ${money(r.discount)} (${pct(r.effectivePct)} del pago)`} />
        <div className="grid grid-cols-3 gap-3">
          <MiniStat label="Comisión" value={money(r.fee)} />
          <MiniStat label="IVA de la comisión" value={money(r.feeVat)} />
          <MiniStat label="Descuento total" value={money(r.discount)} />
        </div>
        {charge ? (
          <Explainer title="¿Y si quieres que te queden los {money(amount)}?">
            Tu precio tendría que ser {money(charge)}. Mejor considera la comisión al fijar tus precios para todos, en vez de cobrar un recargo solo a quien
            paga con tarjeta.
          </Explainer>
        ) : null}
      </div>
    </div>
  )
}
