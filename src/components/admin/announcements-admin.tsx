"use client"

import * as React from "react"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChoiceChips } from "@/components/admin/choice-chips"
import { Field } from "@/components/app/field"
import { ANNOUNCEMENT_ACTIVITY, ANNOUNCEMENT_PLANS, type AnnouncementActivity, type AnnouncementPlan } from "@/lib/support"
import { cn } from "@/lib/utils"
import { previewAnnouncement, removeAnnouncement, sendAnnouncement } from "@/server/actions/announcements"

export type AnnouncementRow = { id: string; title: string; body: string; segment: string; recipients: number; read: number; push: boolean; at: string }

const options = <T extends string>(o: Record<T, string>) => (Object.keys(o) as T[]).map((value) => ({ value, label: o[value] }))

export function AnnouncementsAdmin({ rubros: rubroOptions, rows, canPush }: { rubros: string[]; rows: AnnouncementRow[]; canPush: boolean }) {
  const [plan, setPlan] = React.useState<AnnouncementPlan>("ALL")
  const [activity, setActivity] = React.useState<AnnouncementActivity>("ALL")
  const [rubros, setRubros] = React.useState<string[]>([])
  const [title, setTitle] = React.useState("")
  const [body, setBody] = React.useState("")
  const [url, setUrl] = React.useState("")
  const [push, setPush] = React.useState(false)
  const [counted, setCounted] = React.useState<{ key: string; count: number } | null>(null)
  const [errors, setErrors] = React.useState<Record<string, string[] | undefined>>({})
  const [pending, startTransition] = React.useTransition()

  // El total es de la última combinación pedida: si cambió el grupo, se espera el nuevo antes de dejar enviar.
  const key = JSON.stringify([plan, activity, rubros])
  React.useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const r = await previewAnnouncement({ plan, activity, rubros }).catch(() => null)
      if (!cancelled && r?.ok && r.data) setCounted({ key, count: r.data.count })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [plan, activity, rubros, key])
  const count = counted?.key === key ? counted.count : null
  const people = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`

  function send(e: React.FormEvent) {
    e.preventDefault()
    if (count === null || !window.confirm(`¿Enviar “${title}” a ${people(count)}?`)) return
    startTransition(async () => {
      const r = await sendAnnouncement({ plan, activity, rubros, title, body, url, push })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {})
        return void toast.error(r.message)
      }
      setErrors({})
      setTitle("")
      setBody("")
      setUrl("")
      setPush(false)
      toast.success(r.message)
    })
  }

  return (
    <div className="space-y-5">
      <form onSubmit={send} className="grid gap-5 rounded-xl border bg-card p-4 sm:p-5">
        <Field label="Plan">
          <ChoiceChips options={options(ANNOUNCEMENT_PLANS)} value={plan} onChange={setPlan} />
        </Field>
        <Field label="Ventas">
          <ChoiceChips options={options(ANNOUNCEMENT_ACTIVITY)} value={activity} onChange={setActivity} />
        </Field>
        <Field label="Rubro" optional hint="Sin marcar ninguno, llega a todos.">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Rubros">
            {rubroOptions.map((r) => {
              const on = rubros.includes(r)
              return (
                <button
                  key={r}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setRubros((list) => (on ? list.filter((x) => x !== r) : [...list, r]))}
                  className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", on ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted")}
                >
                  {r}
                </button>
              )
            })}
          </div>
        </Field>
        <Field label="Título" htmlFor="av-titulo" error={errors.title?.[0]}>
          <Input id="av-titulo" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="h-10" />
        </Field>
        <Field label="Mensaje" htmlFor="av-mensaje" error={errors.body?.[0]}>
          <Textarea id="av-mensaje" value={body} onChange={(e) => setBody(e.target.value)} maxLength={400} rows={3} />
        </Field>
        <Field label="Pantalla que abre" htmlFor="av-url" optional error={errors.url?.[0]} hint="Ej: /dashboard/radar">
          <Input id="av-url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={200} className="h-10" />
        </Field>
        {canPush ? (
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} className="size-4 accent-primary" />
            Avisar también en el celular a quienes activaron los avisos
          </label>
        ) : null}
        <Button type="submit" size="lg" className="h-10 sm:justify-self-end" disabled={pending || !count}>
          {pending || count === null ? <Loader2 className="animate-spin" /> : null}
          {count === null ? "Contando…" : `Enviar a ${people(count)}`}
        </Button>
      </form>
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((a) => (
            <li key={a.id} className="flex items-start gap-3 p-4 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{a.title}</p>
                <p className="text-muted-foreground">{a.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Enviado el {a.at} a: {a.segment}. Llegó a {people(a.recipients)}; {a.read} ya {a.read === 1 ? "lo abrió o cerró" : "lo abrieron o cerraron"}.{a.push ? " Con aviso al celular." : ""}
                </p>
              </div>
              <Remove id={a.id} title={a.title} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Remove({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Retirar el aviso ${title}`}
      disabled={pending}
      onClick={() => {
        if (!window.confirm(`¿Retirar “${title}”? Dejará de verse para quienes no lo han cerrado.`)) return
        startTransition(async () => {
          const r = await removeAnnouncement(id)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
    </Button>
  )
}
