"use client"

import * as React from "react"
import { Loader2, Target } from "lucide-react"
import { toast } from "sonner"
import { Field } from "@/components/app/field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveGoals, type GoalsInput } from "@/server/actions/admin-customers"

const FIELDS = [
  { key: "signups", label: "Cuentas nuevas", hint: "Cuántas personas en el mes", decimal: false },
  { key: "activation", label: "Activación (%)", hint: "Que anoten su primera venta", decimal: true },
  { key: "conversion", label: "Conversión (%)", hint: "Que paguen su plan", decimal: true },
] as const

/** Vacío es sin meta. Los porcentajes aceptan coma o punto. */
const parse = (v: string, decimal: boolean) => {
  const s = v.replace("%", "").trim()
  if (!s) return null
  return Number(decimal ? s.replace(",", ".") : s.replace(/\./g, ""))
}

export function GoalsForm({ initial }: { initial: GoalsInput }) {
  const [open, setOpen] = React.useState(false)
  const [v, setV] = React.useState(
    () => Object.fromEntries(FIELDS.map((f) => [f.key, initial[f.key] === null ? "" : String(initial[f.key]).replace(".", ",")])) as Record<keyof GoalsInput, string>,
  )
  const [errors, setErrors] = React.useState<Record<string, string[] | undefined>>({})
  const [pending, start] = React.useTransition()
  const empty = FIELDS.every((f) => initial[f.key] === null)

  if (!open)
    return (
      <div className="border-t border-dashed px-4 py-2.5">
        <Button type="button" variant={empty ? "default" : "ghost"} size="sm" onClick={() => setOpen(true)}>
          <Target />
          {empty ? "Fijar metas" : "Cambiar metas"}
        </Button>
      </div>
    )
  return (
    <form
      noValidate
      className="space-y-4 border-t border-dashed px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault()
        const input = Object.fromEntries(FIELDS.map((f) => [f.key, parse(v[f.key], f.decimal)])) as GoalsInput
        const wrong = FIELDS.filter((f) => Number.isNaN(input[f.key]))
        if (wrong.length) return setErrors(Object.fromEntries(wrong.map((f) => [f.key, ["Escribe solo el número"]])))
        start(async () => {
          const r = await saveGoals(input)
          if (r.ok) {
            toast.success(r.message)
            setOpen(false)
          } else {
            setErrors(r.fieldErrors ?? {})
            toast.error(r.message)
          }
        })
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`meta-${f.key}`} hint={f.hint} error={errors[f.key]?.[0]}>
            <Input
              id={`meta-${f.key}`}
              inputMode={f.decimal ? "decimal" : "numeric"}
              autoComplete="off"
              maxLength={9}
              placeholder="Sin meta"
              value={v[f.key]}
              onChange={(e) => {
                setV((x) => ({ ...x, [f.key]: e.target.value }))
                setErrors({})
              }}
            />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Guardar metas
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <span className="text-xs text-muted-foreground">Siguen valiendo los próximos meses hasta que las cambies.</span>
      </div>
    </form>
  )
}
