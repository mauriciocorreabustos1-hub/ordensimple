import type { Metadata } from "next"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/app/page-header"
import { AlertsList } from "@/components/app/alerts-list"
import { alertAction } from "@/lib/alert-actions"
import { ago } from "@/lib/activity-format"
import { formatDate } from "@/lib/dates"
import { can } from "@/lib/roles"
import { settingsHref } from "@/lib/settings-sections"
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
      <AlertsList
        // Con avisos nuevos la lista empieza de cero (los que se marcaron ya no vienen).
        key={alerts[0]?.id ?? "vacio"}
        rows={alerts.map((a) => ({
          id: a.id,
          title: a.title,
          body: a.body,
          url: a.url ?? "/dashboard",
          action: alertAction(a.url),
          isNew: !a.readAt,
          when: ago(a.createdAt, now),
          date: formatDate(a.createdAt, ctx.timezone),
          iso: a.createdAt.toISOString(),
        }))}
      />
    </div>
  )
}
