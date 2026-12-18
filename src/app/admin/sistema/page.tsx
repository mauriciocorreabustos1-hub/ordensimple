import type { Metadata } from "next"
import { CheckCircle2 } from "lucide-react"
import { AdminView, Block, pageParam, Pager } from "@/components/admin/admin-view"
import { ClearErrorsButton } from "@/components/admin/clear-errors-button"
import { SystemPanel } from "@/components/admin/control-panels"
import { ADMIN_TZ } from "@/lib/admin-range"
import { formatNumber } from "@/lib/currency"
import { formatDateTime } from "@/lib/dates"
import { db } from "@/lib/db"
import { maskText } from "@/lib/mask"
import { mercadoPagoAccount } from "@/lib/mercadopago"
import { BILLING_ENABLED, PLANS_ENFORCED } from "@/lib/plans"
import { requireAdmin } from "@/server/admin"
import { getNavCounts, listErrors } from "@/server/queries/admin"
import { getSystemHealth } from "@/server/queries/control"
import { getLicenseHealth } from "@/server/queries/licenses"

export const metadata: Metadata = { title: "Sistema" }

export default async function SystemPage({ searchParams }: PageProps<"/admin/sistema">) {
  await requireAdmin()
  const params = await searchParams
  const page = pageParam(params.pagina)
  const [health, errors, counts, mpAccount, ml, subCounts] = await Promise.all([
    getSystemHealth(),
    listErrors(page),
    getNavCounts(),
    mercadoPagoAccount(),
    getLicenseHealth(),
    db.subscription.groupBy({ by: ["status"], _count: true }),
  ])
  const subsBy = (status: string) => subCounts.find((c) => c.status === status)?._count ?? 0
  return (
    <AdminView id="sistema">
      <SystemPanel
        health={health}
        errors24={counts.errors}
        mercadoPago={{
          name: "Mercado Pago",
          state: mpAccount.ok && !mpAccount.test ? "ok" : "bad",
          text: mpAccount.ok ? (mpAccount.test ? "Conectado a una cuenta de prueba" : "Conectado") : mpAccount.reason,
        }}
        mercadoLibre={{
          name: "Mercado Libre",
          state: ml.failing ? "bad" : ml.connected ? "ok" : "off",
          text: ml.failing ? "No responde: revisa Códigos Pro" : ml.connected ? "Conectado" : "Sin conectar",
        }}
      />
      <Block id="cobros" title="Cobros (Mercado Pago)">
        <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Cuenta conectada</p>
            {mpAccount.ok ? (
              mpAccount.test ? (
                <p className="font-medium text-danger">Es una cuenta de PRUEBA: no cobra dinero real</p>
              ) : (
                <p className="font-medium text-success">Cuenta real{mpAccount.site === "MLC" ? " de Chile" : ` (${mpAccount.site})`}</p>
              )
            ) : (
              <p className="font-medium text-danger">{mpAccount.reason}</p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Cobro</p>
            <p className="font-medium">
              {BILLING_ENABLED ? "Encendido" : "Apagado (lanzamiento)"}
              {PLANS_ENFORCED ? ", con los límites del plan Gratis" : ""}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Suscripciones</p>
            <p className="font-medium">
              {formatNumber(subsBy("authorized"))} activas, {formatNumber(subsBy("pending"))} pendientes y {formatNumber(subsBy("cancelled"))} canceladas
            </p>
          </div>
        </div>
      </Block>
      <Block id="errores" title="Errores" description={`${formatNumber(counts.errors)} en las últimas 24 horas.`} actions={errors.total ? <ClearErrorsButton /> : null}>
        {errors.total === 0 ? (
          <p className="flex items-center gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 shrink-0 text-success" />
            No hay errores registrados. Si ocurre alguno, aparecerá aquí y te avisaremos por correo.
          </p>
        ) : (
          <ul className="grid gap-2">
            {errors.rows.map((e) => (
              <li key={e.id} className="space-y-1 rounded-xl border bg-card p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {e.method ? `${e.method} ` : ""}
                    {e.path ? maskText(e.path) : "Sin ruta"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(e.createdAt, ADMIN_TZ)}, {e.source}
                  </span>
                </div>
                <p className="break-words text-destructive">{maskText(e.message)}</p>
                {e.digest ? <p className="text-xs text-muted-foreground">Código: {e.digest}</p> : null}
              </li>
            ))}
          </ul>
        )}
        <Pager path="/admin/sistema" params={params} page={page} pages={errors.pages} total={errors.total} hash="#errores" />
      </Block>
    </AdminView>
  )
}
