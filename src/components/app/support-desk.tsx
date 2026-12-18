"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChoiceChips } from "@/components/admin/choice-chips"
import { Field } from "@/components/app/field"
import { TicketThread, type ThreadMessage } from "@/components/app/ticket-thread"
import { TICKET_STATUS, TICKET_TOPICS, type TicketTopic } from "@/lib/support"
import { createTicket, replyTicket } from "@/server/actions/support"

export type DeskTicket = { id: string; subject: string; topic: string; status: keyof typeof TICKET_STATUS; at: string; messages: ThreadMessage[] }

export function SupportDesk({ tickets }: { tickets: DeskTicket[] }) {
  const [topic, setTopic] = React.useState<TicketTopic>("duda")
  const [subject, setSubject] = React.useState("")
  const [body, setBody] = React.useState("")
  const [errors, setErrors] = React.useState<Record<string, string[] | undefined>>({})
  const [pending, startTransition] = React.useTransition()

  function send(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await createTicket({ topic, subject, body })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {})
        return void toast.error(r.message)
      }
      setErrors({})
      setSubject("")
      setBody("")
      toast.success(r.message)
    })
  }

  return (
    <div className="space-y-10">
      <form onSubmit={send} className="grid gap-5 rounded-xl border bg-card p-4 sm:p-5">
        <Field label="¿De qué se trata?">
          <ChoiceChips options={TICKET_TOPICS.map((t) => ({ value: t.value, label: t.label }))} value={topic} onChange={setTopic} />
        </Field>
        <Field label="Título" htmlFor="ayuda-titulo" error={errors.subject?.[0]}>
          <Input id="ayuda-titulo" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="Ej: No puedo cerrar la caja de ayer" className="h-10" />
        </Field>
        <Field label="Cuéntanos" htmlFor="ayuda-mensaje" error={errors.body?.[0]} hint="Qué querías hacer, qué pasó y en qué pantalla. No escribas contraseñas ni datos de tarjetas.">
          <Textarea id="ayuda-mensaje" value={body} onChange={(e) => setBody(e.target.value)} maxLength={3000} rows={5} />
        </Field>
        <Button type="submit" size="lg" className="h-10 sm:justify-self-end" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Enviar consulta
        </Button>
      </form>

      {tickets.length ? (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold tracking-tight">Tus consultas</h2>
          <ul className="space-y-3">
            {tickets.map((t, i) => (
              <li key={t.id}>
                <details className="group rounded-xl border bg-card" open={i === 0}>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-4">
                    <span className="min-w-0 flex-1 font-medium">{t.subject}</span>
                    <Badge variant={t.status === "ANSWERED" ? "default" : "outline"}>{TICKET_STATUS[t.status].customer}</Badge>
                    <span className="w-full text-xs text-muted-foreground">
                      {t.topic}. Último mensaje: {t.at}
                    </span>
                  </summary>
                  <div className="space-y-4 border-t p-4">
                    <TicketThread messages={t.messages} />
                    <Reply id={t.id} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function Reply({ id }: { id: string }) {
  const [text, setText] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        startTransition(async () => {
          const r = await replyTicket(id, text)
          if (!r.ok) return void toast.error(r.fieldErrors?.body?.[0] ?? r.message)
          setText("")
          toast.success(r.message)
        })
      }}
    >
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={3000} aria-label="Escribir otro mensaje" placeholder="Escribir otro mensaje" />
      <Button type="submit" size="sm" variant="outline" disabled={pending || text.trim().length < 5}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Enviar mensaje
      </Button>
    </form>
  )
}
