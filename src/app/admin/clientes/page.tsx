import type { Metadata } from "next"
import Link from "next/link"
import { Search } from "lucide-react"
import { ActiveFilter, AdminView, Empty, pageParam, Pager } from "@/components/admin/admin-view"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ago } from "@/lib/activity-format"
import { formatNumber } from "@/lib/currency"
import { CUSTOMER_KIND_KEYS, CUSTOMER_KINDS, type CustomerKind } from "@/lib/customer-kind"
import { HEALTH_LEVEL_KEYS, HEALTH_LEVELS, HEALTH_PARTS, type HealthLevel } from "@/lib/health-score"
import { cn } from "@/lib/utils"
import { adminRange } from "@/lib/admin-range"
import { requireAdmin } from "@/server/admin"
import { listCustomers } from "@/server/queries/customers"
import { BUSINESS_EVENT_KEYS, BUSINESS_EVENTS, businessesWith } from "@/server/queries/kpis"

export const metadata: Metadata = { title: "Salud de clientes" }

type Part = keyof typeof HEALTH_PARTS
const TONE: Record<HealthLevel, string> = { SANA: "text-success", ATENCION: "text-warning", RIESGO: "text-danger", NUEVA: "text-muted-foreground", SIN_PARTIR: "text-muted-foreground" }
const PART_LABEL: Record<Part, string> = { venta: "Última venta", frecuencia: "Días con ventas", tendencia: "Tendencia", entrada: "Última entrada", variedad: "Funciones que usa" }

export default async function CustomersPage({ searchParams }: PageProps<"/admin/clientes">) {
  await requireAdmin()
  const params = await searchParams
  const kind = CUSTOMER_KIND_KEYS.find((k) => k === params.tipo)
  const level = HEALTH_LEVEL_KEYS.find((l) => l === params.salud)
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : ""
  const now = new Date()
  // Desde un indicador del Resumen: los negocios que hay detrás de esa cifra, con sus fechas.
  const event = BUSINESS_EVENT_KEYS.find((k) => k === params.ver)
  const range = adminRange(params)
  const risk = params.riesgo === "1"
  const only = event ? await businessesWith(event, range) : undefined
  const data = await listCustomers({ kind, level, q, risk, only, page: pageParam(params.pagina) }, now)
  const units = event ? BUSINESS_EVENTS[event].units : null
  const kept = { ...(event ? { ver: event, desde: range.desde, hasta: range.hasta } : {}), ...(risk ? { riesgo: "1" } : {}) }
  const href = (k?: CustomerKind, l?: HealthLevel) => `/admin/clientes?${new URLSearchParams({ ...kept, ...(k ? { tipo: k } : {}), ...(l ? { salud: l } : {}), ...(q ? { q } : {}) })}`
  const chip = (key: string, label: string, count: number | null, on: boolean, to: string, hint?: string) => (
    <Button key={key} variant={on ? "default" : "outline"} size="sm" className="rounded-full" asChild>
      <Link href={to} prefetch={false} title={hint} aria-current={on ? "true" : undefined}>
        {label}
        {count !== null ? <span className={cn("tabular rounded-full px-1.5 text-xs", on ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>{formatNumber(count)}</span> : null}
      </Link>
    </Button>
  )
  return (
    <AdminView id="clientes" range={event ? range : undefined}>
      <div className="space-y-4">
        <form action="/admin/clientes" role="search" className="flex flex-wrap gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" defaultValue={q} placeholder="Buscar por negocio o dueño" aria-label="Buscar por negocio o dueño" className="h-9 w-full pl-9 sm:w-72" />
          </div>
          {Object.entries(kept).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {kind ? <input type="hidden" name="tipo" value={kind} /> : null}
          {level ? <input type="hidden" name="salud" value={level} /> : null}
          <Button type="submit" variant="outline" size="lg" className="max-sm:flex-1">
            Buscar
          </Button>
        </form>
        <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-4">
          <p className="text-sm font-medium text-muted-foreground">Cliente</p>
          <div className="flex flex-wrap gap-2">
            {chip("todos", "Todos", null, !kind, href(undefined, level))}
            {CUSTOMER_KIND_KEYS.map((k) => chip(k, CUSTOMER_KINDS[k].label, data.kinds[k], kind === k, href(k, level), CUSTOMER_KINDS[k].hint))}
          </div>
          <p className="text-sm font-medium text-muted-foreground">Salud</p>
          <div className="flex flex-wrap gap-2">
            {chip("todas", "Todas", null, !level, href(kind, undefined))}
            {HEALTH_LEVEL_KEYS.map((l) => chip(l, HEALTH_LEVELS[l].label, data.levels[l], level === l, href(kind, l), HEALTH_LEVELS[l].hint))}
          </div>
        </div>

        {event || risk ? (
          <ActiveFilter clear="/admin/clientes">
            {event ? `${BUSINESS_EVENTS[event].label}, ${range.label}: ` : "Pagan y están en riesgo de irse: "}
            <strong>{data.total === 1 ? "1 negocio" : `${formatNumber(data.total)} negocios`}</strong>
            {units && data.sum ? `, ${formatNumber(data.sum)} ${units[data.sum === 1 ? 0 : 1]}` : ""}
          </ActiveFilter>
        ) : null}
        {data.rows.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {data.rows.map((c) => {
              const scored = c.health.level !== "NUEVA" && c.health.level !== "SIN_PARTIR"
              return (
                <li key={c.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-4 gap-y-1 px-4 py-3 text-sm md:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1.1fr)_9rem] md:items-center">
                  <span
                    className={cn("row-span-2 pt-1 font-display text-2xl leading-none font-semibold tabular-nums md:row-span-1 md:pt-0", TONE[c.health.level])}
                    title={scored ? (Object.keys(HEALTH_PARTS) as Part[]).map((k) => `${PART_LABEL[k]}: ${c.health.parts[k]} de ${HEALTH_PARTS[k]}`).join("\n") : undefined}
                  >
                    {scored ? c.health.score : <span aria-hidden className="mt-2.5 block h-0.5 w-5 rounded bg-current opacity-50" />}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link href={`/admin/usuarios/${c.owner.id}?negocio=${c.id}`} prefetch={false} className="truncate font-medium hover:underline">
                        {c.name}
                      </Link>
                      <Badge variant={c.kind === "PAYING" ? "default" : "outline"}>{CUSTOMER_KINDS[c.kind].label}</Badge>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.owner.name}
                      {c.type ? `, ${c.type.split(" · ").join(", ").toLowerCase()}` : ""}
                    </p>
                  </div>
                  <div className="min-w-0 max-md:col-start-2">
                    <p className={cn("font-medium", TONE[c.health.level])}>{HEALTH_LEVELS[c.health.level].label}</p>
                    <p className="text-xs text-muted-foreground">{c.health.reason}</p>
                  </div>
                  <p className="text-xs text-muted-foreground max-md:col-start-2">
                    {units && only ? `${formatNumber(only.get(c.id) ?? 0)} ${units[only.get(c.id) === 1 ? 0 : 1]}` : `${formatNumber(c.sales30)} ${c.sales30 === 1 ? "venta" : "ventas"} en 30 días`}
                    <span className="block">{c.seenAt ? `Entró ${ago(c.seenAt, now)}` : "Sin registro de entradas"}</span>
                  </p>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty>Ningún negocio coincide con estos filtros.</Empty>
        )}
        <Pager path="/admin/clientes" params={params} page={data.page} pages={data.pages} total={data.total} />
        <p className="max-w-3xl text-xs text-muted-foreground">
          El puntaje suma: última venta (hasta 30 puntos), días con ventas en el mes (30), si vende más o menos que el mes anterior (15), hace cuánto entró (15) y cuántas funciones usa
          (10). Es una guía para saber a quién llamar, no una predicción.
        </p>
      </div>
    </AdminView>
  )
}
