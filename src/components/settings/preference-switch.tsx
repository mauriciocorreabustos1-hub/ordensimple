"use client"

import * as React from "react"
import { toast } from "sonner"
import { ChoiceChips } from "@/components/admin/choice-chips"
import { Switch } from "@/components/ui/switch"
import type { PreferencesInput } from "@/lib/validations"
import { updatePreferences } from "@/server/actions/settings"

export function PreferenceSwitch({
  name,
  label,
  description,
  checked,
  disabled,
}: {
  name: keyof PreferencesInput
  label: string
  description: string
  checked: boolean
  disabled?: boolean
}) {
  const [optimistic, setOptimistic] = React.useOptimistic(checked)
  const [, startTransition] = React.useTransition()
  const id = `pref-${name}`

  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <label htmlFor={id} className="space-y-0.5">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </label>
      <Switch
        id={id}
        checked={optimistic}
        disabled={disabled}
        onCheckedChange={(value) =>
          startTransition(async () => {
            setOptimistic(value)
            const r = await updatePreferences({ [name]: value })
            if (r.ok) toast.success(r.message ?? "Guardado")
            else toast.error(r.message)
          })
        }
      />
    </div>
  )
}

/** Una preferencia con pocas opciones numéricas (días, por ejemplo). */
export function PreferenceChoice({
  name,
  label,
  hint,
  options,
  value,
  saved,
  disabled,
}: {
  name: "fiadoDays" | "paymentReminderDays"
  label: string
  hint: string
  options: { value: number; label: string }[]
  value: number
  /** Lo que se confirma al guardar: "Plazo del fiado". */
  saved: string
  disabled?: boolean
}) {
  const [current, setCurrent] = React.useOptimistic(value)
  const [, startTransition] = React.useTransition()

  function change(next: number) {
    if (disabled || next === current) return
    startTransition(async () => {
      setCurrent(next)
      const r = await updatePreferences({ [name]: next })
      if (r.ok) toast.success(`${saved}: ${options.find((o) => o.value === next)?.label.toLowerCase()}`)
      else toast.error(r.message)
    })
  }

  return (
    <div className="space-y-2 py-3">
      <p className="text-sm font-medium">{label}</p>
      <ChoiceChips options={options} value={current} onChange={change} />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}
