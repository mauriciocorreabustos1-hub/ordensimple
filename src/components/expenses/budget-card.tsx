"use client"

import * as React from "react"
import { Loader2, Target } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { MoneyInput } from "@/components/app/money-input"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMoney, formatPercent } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { saveBudgets } from "@/server/actions/fixed-expenses"

export type BudgetRow = { id: string; name: string; spent: number; budget: number | null }

/** En qué se va el dinero este mes y, si la categoría tiene presupuesto, cuánto queda. */
export function BudgetCard({
  rows,
  categories,
  currency,
  canEdit,
}: {
  rows: BudgetRow[]
  /** Todas las categorías, con su presupuesto y lo gastado el mes pasado (de referencia). */
  categories: { id: string; name: string; budget: number | null; previous: number }[]
  currency: string
  canEdit: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const money = (n: number) => formatMoney(n, currency)
  const total = rows.reduce((s, r) => s + r.spent, 0)
  const max = Math.max(1, ...rows.map((r) => r.spent))
  const planned = rows.filter((r) => r.budget)
  const budget = planned.reduce((s, r) => s + (r.budget ?? 0), 0)
  const used = planned.reduce((s, r) => s + r.spent, 0)
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>¿En qué se va tu dinero?</CardTitle>
        <CardDescription>{budget ? `Llevas ${money(used)} de los ${money(budget)} que presupuestaste este mes.` : "Gastos de este mes por categoría."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay gastos este mes.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => {
              const over = r.budget !== null && r.spent > r.budget
              const width = r.budget ? Math.min(100, (r.spent / r.budget) * 100) : (r.spent / max) * 100
              return (
                <li key={r.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate">{r.name}</span>
                    <span className="tabular shrink-0 font-medium">{money(r.spent)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full", over ? "bg-danger" : "bg-chart-2")} style={{ width: `${r.spent ? Math.max(3, width) : 0}%` }} />
                  </div>
                  <p className={cn("text-xs", over ? "font-medium text-danger" : "text-muted-foreground")}>
                    {r.budget
                      ? over
                        ? `Te pasaste por ${money(r.spent - r.budget)} de ${money(r.budget)}`
                        : `Quedan ${money(r.budget - r.spent)} de ${money(r.budget)}`
                      : `${formatPercent(total ? r.spent / total : 0, 0)} de tus gastos del mes`}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
        {canEdit && categories.length ? (
          <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
            <Target />
            {budget ? "Cambiar presupuesto" : "Poner un presupuesto"}
          </Button>
        ) : null}
      </CardContent>
      <AppModal open={open} onOpenChange={setOpen} title="Presupuesto del mes" description="Cuánto quieres gastar como máximo en cada categoría. Te avisamos si te pasas. Deja en blanco las que no quieras controlar." noAutoFocus>
        {open ? <BudgetForm categories={categories} currency={currency} onDone={() => setOpen(false)} /> : null}
      </AppModal>
    </Card>
  )
}

function BudgetForm({ categories, currency, onDone }: { categories: { id: string; name: string; budget: number | null; previous: number }[]; currency: string; onDone: () => void }) {
  const [amounts, setAmounts] = React.useState<Record<string, number>>(() => Object.fromEntries(categories.map((c) => [c.id, c.budget ?? 0])))
  const [pending, startTransition] = React.useTransition()
  const set = (id: string, amount: number) => setAmounts((a) => ({ ...a, [id]: amount }))
  const total = Object.values(amounts).reduce((s, n) => s + n, 0)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await saveBudgets(categories.map((c) => ({ categoryId: c.id, amount: amounts[c.id] ?? 0 })))
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message)
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <ul className="divide-y">
        {categories.map((c) => (
          <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-sm font-medium">{c.name}</span>
              {c.previous > 0 ? (
                <button type="button" onClick={() => set(c.id, c.previous)} className="text-left text-xs text-primary hover:underline">
                  Usar lo del mes pasado: {formatMoney(c.previous, currency)}
                </button>
              ) : null}
            </span>
            <MoneyInput value={amounts[c.id] ?? 0} onValueChange={(n) => set(c.id, n)} currency={currency} aria-label={`Presupuesto de ${c.name}`} />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
        <span className="text-muted-foreground">Total del mes</span>
        <span className="tabular text-lg font-semibold">{formatMoney(total, currency)}</span>
      </p>
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar presupuesto
      </Button>
    </form>
  )
}
