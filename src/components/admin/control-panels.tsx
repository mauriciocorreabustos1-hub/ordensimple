import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { RefreshSubscription } from "@/components/admin/refresh-subscription"
import { formatMoney, formatNumber, formatPercent } from "@/lib/currency"
import { formatDate, formatDateTime } from "@/lib/dates"
import { PLANS } from "@/lib/plans"
import { SUB_STATUS } from "@/lib/support"
import { cn } from "@/lib/utils"
import type { listAudit, SaasOverview, SystemHealth } from "@/server/queries/control"

const TZ = "America/Santiago"
const clp = (n: number) => formatMoney(n, "CLP")
const day = (d: Date) => formatDate(d, TZ, { day: "numeric", month: "short", year: "numeric" })

/** Ingresos, bajas y conversión: una hoja de cuentas, con la explicación de cada cifra al lado. */
export function SaasPanel({ data, active30 }: { data: SaasOverview; active30: number }) {
  const rate = (n: number | null) => (n === null ? "Sin datos" : formatPercent(n, 1))
  const rows: { label: string; value: string; note: string; strong?: boolean }[] = [
    { label: "Ingreso mensual (MRR)", value: clp(data.mrr), strong: true, note: `${formatNumber(data.paying)} ${data.paying === 1 ? "negocio paga" : "negocios pagan"} su plan, ${clp(data.arpa)} en promedio. No cuenta planes regalados.` },
    { label: "Ingreso anual (ARR)", value: clp(data.arr), strong: true, note: "El ingreso mensual por 12, si nadie entra ni se va." },
    { label: "Cobrado este mes", value: clp(data.income.month), note: `${formatNumber(data.income.monthCount)} ${data.income.monthCount === 1 ? "cobro" : "cobros"}. El mes pasado: ${clp(data.income.previous)}.` },
    { label: "Usuarios activos", value: formatNumber(active30), note: "Entraron a la app en los últimos 30 días." },
    { label: "Bajas (churn)", value: rate(data.churn), note: data.base ? `${data.lost} ${data.lost === 1 ? "negocio dejó" : "negocios dejaron"} de pagar en 30 días, de ${data.base} que pagaban.` : "Aún no había negocios pagando hace 30 días." },
    { label: "Conversión a pago", value: rate(data.conversion), note: `${data.converted} de ${data.owners} dueños han pagado alguna vez. Llegaron en los últimos 90 días: ${data.cohort.owners}, y ya pagaron ${data.cohort.converted}.` },
  ]
  return (
    <dl className="divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <div key={r.label} className="grid gap-x-6 gap-y-0.5 px-4 py-3 sm:grid-cols-[13rem_9rem_minmax(0,1fr)] sm:items-baseline">
          <dt className={cn("text-sm", r.strong && "font-semibold")}>{r.label}</dt>
          <dd className={cn("tabular font-display text-lg font-semibold sm:text-right", r.strong && "text-primary")}>{r.value}</dd>
          <dd className="text-sm text-muted-foreground">{r.note}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SubscriptionsPanel({ data }: { data: SaasOverview }) {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Suscripciones</h4>
        {data.subscriptions.length ? (
          <ul className="max-h-[30rem] divide-y overflow-y-auto rounded-xl border bg-card">
            {data.subscriptions.map((s) => {
              const owner = s.business.members[0]?.userId
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2">
                      {owner ? (
                        <Link href={`/admin/usuarios/${owner}`} className="font-medium hover:underline">
                          {s.business.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{s.business.name}</span>
                      )}
                      <Badge variant={s.status === "authorized" ? "default" : "outline"}>{SUB_STATUS[s.status] ?? s.status}</Badge>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {PLANS[s.plan].name}, {formatMoney(s.amount, s.currency)} al mes.{" "}
                      {s.lastChargedAt ? `Último cobro el ${day(s.lastChargedAt)}.` : "Aún sin cobros."}{" "}
                      {s.status === "cancelled" ? (s.cancelledAt ? `Cancelada el ${day(s.cancelledAt)}.` : "") : s.nextPaymentAt ? `Próximo el ${day(s.nextPaymentAt)}.` : ""}
                    </p>
                  </div>
                  <RefreshSubscription id={s.id} name={s.business.name} />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Todavía no hay suscripciones.</p>
        )}
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Últimos cobros</h4>
        {data.payments.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {data.payments.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{p.business?.name ?? "Negocio eliminado"}</span>
                  <span className="text-xs text-muted-foreground">
                    {day(p.chargedAt)}, {PLANS[p.plan].name}
                  </span>
                </span>
                <span className="tabular font-medium">{formatMoney(p.amount, p.currency)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Cada cobro de Mercado Pago quedará anotado aquí.</p>
        )}
      </div>
    </div>
  )
}

type Check = { name: string; state: "ok" | "off" | "bad"; text: string }

export function SystemPanel({
  health,
  errors24,
  mercadoPago,
  mercadoLibre,
}: {
  health: SystemHealth
  errors24: number
  mercadoPago: Check
  mercadoLibre: Check
}) {
  const last = health.runs[0]
  const checks: Check[] = [
    { name: "Base de datos", state: health.dbMs > 1000 ? "bad" : "ok", text: `Responde en ${formatNumber(health.dbMs)} ms` },
    last
      ? {
          name: "Tarea diaria",
          state: health.cronLate || !last.ok ? "bad" : "ok",
          text: `${health.cronLate ? "No corre desde el" : "Corrió el"} ${formatDateTime(last.createdAt, TZ)}${last.failed.length ? `. Falló: ${last.failed.join(", ")}` : ` y tardó ${formatNumber(Math.max(1, Math.round(last.ms / 1000)))} s`}`,
        }
      : { name: "Tarea diaria", state: "off", text: "Aún no hay registro. Aparecerá después de la próxima corrida" },
    { name: "Errores de la app", state: errors24 ? "bad" : "ok", text: errors24 ? `${formatNumber(errors24)} en las últimas 24 horas` : "Ninguno en las últimas 24 horas" },
    mercadoPago,
    mercadoLibre,
    {
      name: "Correos (Resend)",
      state: health.email ? "ok" : "bad",
      text: !health.email ? "Falta la clave: no salen correos" : health.campaign?.sentAt ? `Configurado. Última promoción: ${health.campaign.sentCount} enviados y ${health.campaign.failedCount} fallidos` : "Configurado",
    },
    { name: "Avisos al celular", state: health.push ? "ok" : "off", text: health.push ? "Configurado" : "Sin configurar" },
    { name: "Fotos", state: health.photos ? "ok" : "off", text: health.photos ? "Configurado" : "Sin configurar" },
    {
      name: "Conexiones de clientes",
      state: health.brokenWebhooks ? "bad" : "ok",
      text: `${formatNumber(health.webhooks)} activas${health.brokenWebhooks ? `, ${formatNumber(health.brokenWebhooks)} con su último envío fallido` : ""}`,
    },
  ]
  return (
    <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
      {checks.map((c) => (
        <li key={c.name} className="flex items-start gap-3 bg-card px-4 py-3 text-sm sm:last:odd:col-span-2">
          <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", c.state === "ok" ? "bg-success" : c.state === "bad" ? "bg-danger" : "bg-muted-foreground/40")} aria-hidden />
          <span className="min-w-0">
            <span className="block font-medium">
              {c.name}
              <span className="sr-only">{c.state === "ok" ? ": bien" : c.state === "bad" ? ": revisar" : ": sin uso"}</span>
            </span>
            <span className="block text-muted-foreground">{c.text}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function AuditList({ rows }: { rows: Awaited<ReturnType<typeof listAudit>> }) {
  if (!rows.length) return <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Aún no hay acciones registradas. Desde ahora, cada cambio hecho en este panel queda anotado aquí.</p>
  return (
    <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-xl border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
          <span className="min-w-0">
            <span className="font-medium">{r.action}</span>
            {r.detail ? <span className="block break-words text-muted-foreground">{r.detail}</span> : null}
          </span>
          <span className="text-xs text-muted-foreground sm:text-right">
            {formatDateTime(r.createdAt, TZ)}
            <span className="block">{r.actor}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
