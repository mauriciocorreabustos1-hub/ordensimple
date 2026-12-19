import Link from "next/link"
import { TrendTag } from "@/components/admin/trend-tag"
import { Badge } from "@/components/ui/badge"
import type { Trend } from "@/lib/admin-goals"
import { RefreshSubscription } from "@/components/admin/refresh-subscription"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDate, formatDateTime } from "@/lib/dates"
import { PLANS } from "@/lib/plans"
import { SUB_STATUS } from "@/lib/support"
import { maskText } from "@/lib/mask"
import { cn } from "@/lib/utils"
import type { listPayments, listSubscriptions } from "@/server/queries/income"
import type { listAudit, SystemHealth } from "@/server/queries/control"

const TZ = "America/Santiago"
const day = (d: Date) => formatDate(d, TZ, { day: "numeric", month: "short", year: "numeric" })

/** Una hoja de cuentas: concepto, cifra y qué significa. */
export function AccountSheet({ rows }: { rows: { label: string; value: string; note?: React.ReactNode; strong?: boolean; /** Dónde está el detalle. */ href?: string; change?: Trend }[] }) {
  return (
    <dl className="divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <div key={r.label} className="grid gap-x-6 gap-y-0.5 px-4 py-3 sm:grid-cols-[14rem_8rem_minmax(0,1fr)] sm:items-baseline">
          <dt className={cn("text-sm", r.strong && "font-semibold")}>
            {r.href ? (
              <Link href={r.href} prefetch={false} className="hover:underline">
                {r.label}
              </Link>
            ) : (
              r.label
            )}
          </dt>
          <dd className={cn("tabular font-display text-lg font-semibold sm:text-right", r.strong && "text-primary")}>
            {r.value}
            {r.change ? <TrendTag value={r.change} className="ml-2 font-sans sm:ml-0 sm:block" /> : null}
          </dd>
          <dd className="text-sm text-muted-foreground">{r.note}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SubscriptionList({ rows }: { rows: Awaited<ReturnType<typeof listSubscriptions>>["rows"] }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((s) => {
        const owner = s.business.members[0]
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2">
                {owner ? (
                  <Link href={`/admin/usuarios/${owner.userId}`} prefetch={false} className="font-medium hover:underline">
                    {s.business.name}
                  </Link>
                ) : (
                  <span className="font-medium">{s.business.name}</span>
                )}
                <Badge variant={s.status === "authorized" ? "default" : "outline"}>{SUB_STATUS[s.status] ?? s.status}</Badge>
                {owner?.user.isTest ? <Badge variant="secondary">Prueba</Badge> : null}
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
  )
}

export function PaymentList({ rows }: { rows: Awaited<ReturnType<typeof listPayments>>["rows"] }) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((p) => (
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
    {
      name: "Seguimiento de entregas",
      state: health.emailEvents ? "ok" : "off",
      text: health.emailEvents ? "Resend avisa qué correos se entregaron o rebotaron" : "Falta conectar los avisos de Resend: los clics sí se cuentan, las entregas no",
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

export function AuditList({ rows }: { rows: Awaited<ReturnType<typeof listAudit>>["rows"] }) {
  if (!rows.length) return <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No hay acciones registradas en este período. Cada cambio hecho en este panel queda anotado aquí.</p>
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
          <span className="min-w-0">
            <span className="font-medium">{r.action}</span>
            {r.detail ? <span className="block break-words text-muted-foreground">{maskText(r.detail)}</span> : null}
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
