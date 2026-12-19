"use client"

import * as React from "react"
import { Loader2, Mail } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { sendMyOwnerReport, setOwnerReport } from "@/server/actions/admin-customers"
import type { ActionResult } from "@/server/actions/result"

export function OwnerReportPanel({ enabled, last, canManage }: { enabled: boolean; last: string | null; canManage: boolean }) {
  const [pending, start] = React.useTransition()
  const run = (action: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await action()
      if (r.ok) toast.success(r.message)
      else toast.error(r.message)
    })
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block font-medium">Enviar cada lunes en la mañana</span>
          <span className="text-sm text-muted-foreground">{enabled ? (last ? `El último fue el de la semana del ${last}.` : "El primero llega el próximo lunes.") : "Apagado."}</span>
        </span>
        <Switch checked={enabled} disabled={!canManage || pending} onCheckedChange={(on) => run(() => setOwnerReport(on))} aria-label="Enviar el informe cada lunes" />
      </label>
      {canManage ? (
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(sendMyOwnerReport)}>
          {pending ? <Loader2 className="animate-spin" /> : <Mail />}
          Enviarme el de la semana pasada
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">Solo los dueños pueden cambiarlo.</p>
      )}
    </div>
  )
}
