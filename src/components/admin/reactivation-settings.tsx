"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Field } from "@/components/app/field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { REMINDER_TEMPLATES, type ReminderKey } from "@/lib/reminder-templates"
import { previewReactivation, saveReactivation, type ReactivationInput, type ReactivationPreview } from "@/server/actions/admin-customers"

const toInt = (v: string) => Math.max(0, Math.floor(Number(v.replace(/\D/g, "")) || 0))

/** Reglas de los recordatorios automáticos. Antes de encenderlos se puede ver a cuántas personas les llegaría hoy. */
export function ReactivationSettings({ initial, groups, updated }: { initial: ReactivationInput; groups: { key: ReminderKey; label: string; hint: string }[]; updated: string | null }) {
  const [v, setV] = React.useState(initial)
  const [preview, setPreview] = React.useState<ReactivationPreview | null>(null)
  const [pending, start] = React.useTransition()
  const set = (patch: Partial<ReactivationInput>) => {
    setV((x) => ({ ...x, ...patch }))
    setPreview(null)
  }
  const total = preview?.groups.reduce((n, g) => n + g.count, 0) ?? 0
  const waiting = preview?.groups.reduce((n, g) => n + g.waiting, 0) ?? 0
  const skipped = preview
    ? [
        [preview.skipped.consent, "no aceptaron recibir correos"],
        [preview.skipped.recent, "recibieron otro correo hace poco"],
        [preview.skipped.limit, "ya llegaron a su máximo"],
        [preview.skipped.broken, "tienen un correo que rebota o lo marcaron como spam"],
      ].filter(([n]) => n)
    : []

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveReactivation(v)
          if (r.ok) toast.success(r.message)
          else toast.error(Object.values(r.fieldErrors ?? {}).flat()[0] ?? r.message)
        })
      }}
      className="space-y-5 rounded-xl border bg-card p-4 sm:p-5"
    >
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-medium">Enviar recordatorios automáticos</span>
          <span className="text-sm text-muted-foreground">
            {v.enabled ? "Salen una vez al día, con las reglas de abajo." : "Apagado: solo salen los que envías a mano."}
          </span>
        </span>
        <Switch checked={v.enabled} onCheckedChange={(enabled) => set({ enabled })} aria-label="Enviar recordatorios automáticos" />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">A quién</legend>
        {groups.map((g) => (
          <label key={g.key} className="flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={v.segments.includes(g.key)}
              onCheckedChange={(on) => set({ segments: on ? [...v.segments, g.key] : v.segments.filter((s) => s !== g.key) })}
            />
            <span>
              <span className="block font-medium">{g.label}</span>
              <span className="block text-muted-foreground">{g.hint}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Asunto: {REMINDER_TEMPLATES[g.key].subject}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Días entre correos" hint="Cuenta cualquier correo masivo. De 7 a 90.">
          <Input inputMode="numeric" value={String(v.gapDays)} onChange={(e) => set({ gapDays: Math.min(90, toInt(e.target.value)) })} />
        </Field>
        <Field label="Máximo por persona" hint="Recordatorios en 90 días. De 1 a 6.">
          <Input inputMode="numeric" value={String(v.maxPerPerson)} onChange={(e) => set({ maxPerPerson: Math.min(6, toInt(e.target.value)) })} />
        </Field>
        <Field label="Máximo por día" hint="Entre todos los grupos. De 1 a 80.">
          <Input inputMode="numeric" value={String(v.dailyLimit)} onChange={(e) => set({ dailyLimit: Math.min(80, toInt(e.target.value)) })} />
        </Field>
      </div>

      <p className="text-sm text-muted-foreground">
        Solo reciben estos correos quienes aceptaron recibirlos. Cada uno lleva su enlace para no recibir más, y quien lo usa queda fuera de inmediato.
      </p>

      {preview ? (
        <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-sm" role="status">
          <p className="font-medium">{total ? `Hoy les llegaría a ${total} ${total === 1 ? "persona" : "personas"}` : "Hoy no le llegaría a nadie"}{waiting ? `, y ${waiting} más quedarían para los días siguientes` : ""}.</p>
          {skipped.length ? <p className="text-muted-foreground">Quedan fuera: {skipped.map(([n, why]) => `${n} porque ${why}`).join(", ")}.</p> : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Guardar
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await previewReactivation(v)
              if (r.ok && r.data) setPreview(r.data)
              else toast.error((!r.ok && Object.values(r.fieldErrors ?? {}).flat()[0]) || r.message || "No se pudo calcular")
            })
          }
        >
          Ver a cuántos les llegaría hoy
        </Button>
        {updated ? <span className="text-xs text-muted-foreground">{updated}</span> : null}
      </div>
    </form>
  )
}
