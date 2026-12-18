"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Megaphone, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { dismissNotice } from "@/server/actions/announcements"

export type Notice = { id: string; title: string; body: string | null; url: string | null }

/** Avisos del equipo de OrdenSimple, arriba de cada pantalla hasta que la persona los cierra o abre el enlace. */
export function Notices({ notices }: { notices: Notice[] }) {
  const pathname = usePathname()
  const [closed, setClosed] = React.useState<string[]>([])
  const shown = notices.filter((n) => !closed.includes(n.id))
  if (!shown.length || pathname.startsWith("/dashboard/primeros-pasos")) return null
  const close = (id: string) => {
    setClosed((list) => [...list, id])
    void dismissNotice(id).catch(() => {})
  }
  return (
    <ul className="mb-5 divide-y rounded-xl border border-primary/25 bg-primary/[0.06] text-sm">
      {shown.map((n) => (
        <li key={n.id} className="flex items-start gap-3 px-4 py-3">
          <Megaphone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{n.title}</p>
            {n.body ? <p className="whitespace-pre-line text-muted-foreground">{n.body}</p> : null}
            {n.url ? (
              <Link href={n.url} onClick={() => close(n.id)} className="mt-1 inline-block font-medium text-primary hover:underline">
                Ver
              </Link>
            ) : null}
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={`Cerrar el aviso: ${n.title}`} onClick={() => close(n.id)}>
            <X />
          </Button>
        </li>
      ))}
    </ul>
  )
}
