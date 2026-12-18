"use client"

import * as React from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { TicketThread, type ThreadMessage } from "@/components/app/ticket-thread"
import { Reveal } from "@/components/admin/reveal"
import { TICKET_STATUS } from "@/lib/support"
import { answerTicket, closeTicket } from "@/server/actions/support"

export type AdminTicket = {
  id: string
  subject: string
  topic: string
  status: keyof typeof TICKET_STATUS
  at: string
  business: string
  user: { id: string; name: string; email: string } | null
  messages: ThreadMessage[]
}

export function SupportAdmin({ open, rest }: { open: AdminTicket[]; rest: AdminTicket[] }) {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Por responder</h2>
        {open.length ? <TicketList tickets={open} expandFirst /> : <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No hay consultas esperando respuesta.</p>}
      </div>
      {rest.length ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold">Respondidas y cerradas</h2>
          <TicketList tickets={rest} />
        </div>
      ) : null}
    </div>
  )
}

function TicketList({ tickets, expandFirst }: { tickets: AdminTicket[]; expandFirst?: boolean }) {
  return (
    <ul className="space-y-3">
      {tickets.map((t, i) => (
        <li key={t.id}>
          <details className="rounded-xl border bg-card" open={expandFirst && i === 0}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-4">
              <span className="min-w-0 flex-1 font-medium">{t.subject}</span>
              <Badge variant={t.status === "OPEN" ? "default" : "outline"}>{TICKET_STATUS[t.status].team}</Badge>
              <span className="w-full text-xs text-muted-foreground">
                {t.business}. {t.topic}. Último mensaje: {t.at}
              </span>
            </summary>
            <div className="space-y-4 border-t p-4">
              {t.user ? (
                <p className="text-sm">
                  <Link href={`/admin/usuarios/${t.user.id}`} className="font-medium text-primary hover:underline">
                    {t.user.name}
                  </Link>{" "}
                  <Reveal kind="correo" id={t.user.id} masked={t.user.email} label={`Ver el correo de ${t.user.name}`} className="text-muted-foreground" />
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">La cuenta de quien escribió ya no existe.</p>
              )}
              <TicketThread messages={t.messages} />
              <Answer id={t.id} closed={t.status === "CLOSED"} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}

function Answer({ id, closed }: { id: string; closed: boolean }) {
  const [text, setText] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const run = (action: () => ReturnType<typeof closeTicket>, after?: () => void) =>
    startTransition(async () => {
      const r = await action()
      if (!r.ok) return void toast.error(r.fieldErrors?.body?.[0] ?? r.message)
      after?.()
      toast.success(r.message)
    })
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        run(() => answerTicket(id, text), () => setText(""))
      }}
    >
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={3000} aria-label="Respuesta" placeholder="Escribe la respuesta. Le llega por correo y la ve en Soporte." />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending || text.trim().length < 5}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Responder
        </Button>
        {closed ? null : (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => closeTicket(id))}>
            Cerrar consulta
          </Button>
        )}
      </div>
    </form>
  )
}
