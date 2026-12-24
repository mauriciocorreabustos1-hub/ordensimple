import type { Metadata } from "next"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/app/page-header"
import { ago } from "@/lib/activity-format"
import { formatDate } from "@/lib/dates"
import { can } from "@/lib/roles"
import { settingsHref } from "@/lib/settings-sections"
import { cn } from "@/lib/utils"
import { openAlerts } from "@/server/queries/my-alerts"
import { requireBusiness } from "@/server/session"

export const metadata: Metadata = { title: "Avisos" }

/** Los avisos automáticos del negocio: stock, pagos, fiado, pedidos, reservas. Los mismos que llegan al celular. */
export default async function AlertsPage() {
  const ctx = await requireBusiness()
  const now = new Date()
  const alerts = await openAlerts(ctx.user.id, ctx.businessId, now)
  return (
    <div className="space-y-6">
      <PageHeader
        title="Avisos"
        description="Lo que pasó en tu negocio y conviene mirar. Se guardan 90 días."
        actions={
          can(ctx.role, "settings:manage") ? (
            <Button variant="outline" asChild>
              <Link href={settingsHref("avisos")}>Elegir qué avisos recibir</Link>
            </Button>
          ) : null
        }
      />
      {alerts.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {alerts.map((a) => {
            const isNew = !a.readAt
            return (
              <li key={a.id}>
                <Link href={a.url ?? "/dashboard"} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-accent/40">
                  <span className="min-w-0 flex-1">
                    <span className={cn("block", isNew ? "font-semibold" : "font-medium")}>
                      {a.title}
                      {isNew ? <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">Nuevo</span> : null}
                    </span>
                    {a.body ? <span className="block text-muted-foreground">{a.body}</span> : null}
                    <time dateTime={a.createdAt.toISOString()} title={formatDate(a.createdAt, ctx.timezone)} className="mt-0.5 block text-xs text-muted-foreground">
                      {ago(a.createdAt, now)}
                    </time>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          Todavía no hay avisos. Aquí quedarán los productos por agotarse o por vencer, los pagos cercanos, el fiado atrasado, los pedidos web y las reservas.
        </p>
      )}
    </div>
  )
}
