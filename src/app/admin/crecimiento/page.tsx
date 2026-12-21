import type { Metadata } from "next"
import { BarChart3, Megaphone } from "lucide-react"
import { AdminView } from "@/components/admin/admin-view"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ADMIN_TZ, adminRange } from "@/lib/admin-range"
import { formatNumber } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { AI_SOURCES, originLabel } from "@/lib/signup-source"
import { cn } from "@/lib/utils"
import { requireAdmin } from "@/server/admin"
import { getFeatureAdoption, getOriginStats } from "@/server/queries/admin-detail"

export const metadata: Metadata = { title: "Origen y uso" }

export default async function GrowthPage({ searchParams }: PageProps<"/admin/crecimiento">) {
  await requireAdmin()
  const range = adminRange(await searchParams)
  const [origins, adoption] = await Promise.all([getOriginStats(range), getFeatureAdoption()])
  const ai = origins.filter((o) => AI_SOURCES.includes(o.source))
  const fromAi = { users: ai.reduce((n, o) => n + o.users, 0), paying: ai.reduce((n, o) => n + o.paying, 0) }
  return (
    <AdminView id="crecimiento" range={range}>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="size-4 text-primary" />
              De dónde llegan
            </CardTitle>
            <CardDescription>
              Personas que se registraron {range.label}, según el enlace del anuncio por el que entraron, y cuántas avanzaron.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {origins.length ? (
              <div className="-mx-2 overflow-x-auto px-2">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Origen</th>
                      <th className="py-2 pr-3 text-right font-medium">Se registraron</th>
                      <th className="py-2 pr-3 text-right font-medium">Crearon su negocio</th>
                      <th className="py-2 pr-3 text-right font-medium">Vendieron</th>
                      <th className="py-2 text-right font-medium">Pagan</th>
                    </tr>
                  </thead>
                  <tbody className="tabular">
                    {origins.map((o) => (
                      <tr key={`${o.source}|${o.campaign}`} className="border-b last:border-0">
                        <td className="py-2 pr-3 capitalize">{originLabel({ signupSource: o.source === "Directo / sin dato" ? null : o.source, signupCampaign: o.campaign })}</td>
                        <td className="py-2 pr-3 text-right font-medium">{formatNumber(o.users)}</td>
                        <td className="py-2 pr-3 text-right">{formatNumber(o.business)}</td>
                        <td className="py-2 pr-3 text-right">{formatNumber(o.selling)}</td>
                        <td className={cn("py-2 text-right", o.paying > 0 && "font-semibold text-success")}>{formatNumber(o.paying)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nadie se registró en este período.</p>
            )}
            {fromAi.users ? (
              <p className="text-sm">
                Desde asistentes con IA (ChatGPT, Perplexity, Gemini y otros): <strong>{formatNumber(fromAi.users)}</strong>{" "}
                {fromAi.users === 1 ? "persona" : "personas"}, {formatNumber(fromAi.paying)} {fromAi.paying === 1 ? "paga" : "pagan"}.
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Para que cada anuncio aparezca aquí, usa enlaces como <code className="rounded bg-muted px-1">ordensimple.cl/?utm_source=instagram&amp;utm_campaign=escanear</code>.
              Sin enlace propio, se usa la página de donde vino (Instagram, Facebook, Google…) o queda como “Directo”.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="size-4 text-primary" />
              Funciones más usadas
            </CardTitle>
            <CardDescription>
              Cuántos de tus {formatNumber(adoption.total)} negocios usaron cada función en los últimos 30 días. Te dice qué vale la pena
              mejorar y qué casi nadie usa.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {adoption.rows.map((r) => {
              const pct = adoption.total ? r.count / adoption.total : 0
              return (
                <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[16rem_minmax(0,1fr)_5.5rem]">
                  <span className="truncate">
                    {r.label}
                    {"note" in r && r.note ? <span className="text-xs text-muted-foreground"> ({r.note})</span> : null}
                  </span>
                  <span className="tabular text-right text-muted-foreground sm:order-last">
                    {formatNumber(r.count)} ({Math.round(pct * 100)}%)
                  </span>
                  <div className="col-span-2 h-2 overflow-hidden rounded-full bg-muted sm:col-span-1">
                    <div className={cn("h-full rounded-full", "tracked" in r ? "bg-chart-2" : "bg-chart-1")} style={{ width: `${Math.max(pct * 100, r.count ? 2 : 0)}%` }} />
                  </div>
                </div>
              )
            })}
            <p className="pt-2 text-xs text-muted-foreground">
              En verde, lo que sale de los datos de cada negocio. En la otra barra, el uso de pantallas y del escáner
              {adoption.trackedSince ? `, que se mide desde el ${formatDate(new Date(adoption.trackedSince + "T12:00:00"), ADMIN_TZ, { day: "numeric", month: "long" })}` : ", que se empieza a medir desde hoy"}.
            </p>
          </CardContent>
        </Card>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <BarChart3 className="size-3.5" />
          Las visitas a la página (personas, países, dispositivos) se ven en Vercel, en tu proyecto, sección Analytics.
        </p>
      </div>
    </AdminView>
  )
}
