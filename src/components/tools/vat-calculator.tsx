"use client"

import * as React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { Explainer } from "@/components/app/explainer"
import { MiniStat, ResultBox } from "@/components/tools/tool-shell"
import { formatMoney } from "@/lib/currency"
import { addVat, splitGross } from "@/lib/public-calculators"
import { cn } from "@/lib/utils"

/** Calculadora de IVA (Chile, 19 %): quitar el IVA de un monto que lo incluye o agregárselo a un neto. */
export function VatCalculator() {
  const [amount, setAmount] = React.useState(11_900)
  const [mode, setMode] = React.useState<"quitar" | "agregar">("quitar")
  const r = mode === "quitar" ? splitGross(amount) : addVat(amount)
  const money = (n: number) => formatMoney(n, "CLP")

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardContent className="grid gap-5">
          <div role="radiogroup" aria-label="Qué quieres calcular" className="grid grid-cols-2 gap-2">
            {(
              [
                ["quitar", "Quitar el IVA", "El monto ya incluye IVA"],
                ["agregar", "Agregar el IVA", "El monto es neto"],
              ] as const
            ).map(([id, title, hint]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={mode === id}
                onClick={() => setMode(id)}
                className={cn(
                  "rounded-xl border p-3 text-left transition-colors",
                  mode === id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted",
                )}
              >
                <span className="block font-semibold">{title}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
          <Field label={mode === "quitar" ? "Monto con IVA" : "Monto neto (sin IVA)"} hint={mode === "quitar" ? "Por ejemplo, el total de una boleta." : "Por ejemplo, tu precio antes de impuestos."}>
            <MoneyInput value={amount} onValueChange={setAmount} currency="CLP" aria-label="Monto" autoFocus />
          </Field>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <ResultBox label={mode === "quitar" ? "Neto (sin IVA)" : "Total con IVA"} value={money(mode === "quitar" ? r.net : r.gross)} sub="IVA de Chile: 19 %" />
        <div className="grid grid-cols-3 gap-3">
          <MiniStat label="Neto" value={money(r.net)} />
          <MiniStat label="IVA (19 %)" value={money(r.vat)} />
          <MiniStat label="Total" value={money(r.gross)} />
        </div>
        <Explainer title="En palabras simples">
          {mode === "quitar"
            ? `De ${money(r.gross)}, ${money(r.vat)} son IVA y no son tuyos: los declaras y pagas al SII. Lo que realmente vendiste es ${money(r.net)}. Se calcula dividiendo por 1,19, no restando el 19 %.`
            : `Para cobrar ${money(r.net)} netos, tu precio con IVA es ${money(r.gross)}: le sumas el 19 % (${money(r.vat)}).`}
        </Explainer>
      </div>
    </div>
  )
}
