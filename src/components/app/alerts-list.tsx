"use client"

import * as React from "react"
import Link from "next/link"
import { Check, ChevronRight } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { setAlertsDone } from "@/server/actions/alerts"

export type AlertRow = { id: string; title: string; body: string | null; url: string; action: string; isNew: boolean; when: string; date: string; iso: string }

/** Los avisos, cada uno con lo que hay que hacer. “Listo” lo saca de la lista y se puede deshacer. */
export function AlertsList({ rows }: { rows: AlertRow[] }) {
  const [hidden, setHidden] = React.useState<string[]>([])
  const [, startTransition] = React.useTransition()
  const shown = rows.filter((r) => !hidden.includes(r.id))

  function restore(ids: string[]) {
    setHidden((h) => h.filter((id) => !ids.includes(id)))
  }
  function done(ids: string[]) {
    setHidden((h) => [...h, ...ids])
    startTransition(async () => {
      const r = await setAlertsDone(ids, true).catch(() => ({ ok: false as const, message: "No pudimos guardar el cambio. Revisa tu conexión." }))
      if (!r.ok) {
        restore(ids)
        toast.error(r.message)
        return
      }
      toast.success(ids.length === 1 ? "Aviso listo" : `${ids.length} avisos listos`, {
        action: {
          label: "Deshacer",
          onClick: () =>
            startTransition(async () => {
              const back = await setAlertsDone(ids, false).catch(() => ({ ok: false as const, message: "No pudimos deshacerlo. Revisa tu conexión." }))
              if (back.ok) restore(ids)
              else toast.error(back.message)
            }),
        },
      })
    })
  }

  if (!shown.length) {
    return (
      <p role="status" className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
        No tienes avisos por atender. Aquí quedarán los productos por agotarse o por vencer, los pagos cercanos, el fiado atrasado, los pedidos web y las reservas.
      </p>
    )
  }
  return (
    <div className="space-y-3">
      {shown.length > 1 ? (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" className="max-sm:h-10" onClick={() => done(shown.map((r) => r.id))}>
            <Check className="size-4" />
            Marcar todos como listos
          </Button>
        </div>
      ) : null}
      <ul className="divide-y rounded-xl border bg-card">
        {shown.map((a) => (
          <li key={a.id} className="flex items-center gap-1 pr-2">
            <Link href={a.url} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-3 text-sm transition-colors hover:bg-accent/40">
              <span className="min-w-0 flex-1">
                <span className={cn("block", a.isNew ? "font-semibold" : "font-medium")}>
                  {a.title}
                  {a.isNew ? <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">Nuevo</span> : null}
                </span>
                {a.body ? <span className="block text-muted-foreground">{a.body}</span> : null}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <time dateTime={a.iso} title={a.date}>
                    {a.when}
                  </time>
                  <span className="font-medium text-primary sm:hidden">{a.action}</span>
                </span>
              </span>
              <span className="shrink-0 font-medium text-primary max-sm:hidden">{a.action}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden />
            </Link>
            <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label={`Marcar como listo: ${a.title}`} title="Marcar como listo" onClick={() => done([a.id])}>
              <Check className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
