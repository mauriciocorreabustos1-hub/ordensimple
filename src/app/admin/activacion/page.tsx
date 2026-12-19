import type { Metadata } from "next"
import Link from "next/link"
import { AdminView, Block, Empty } from "@/components/admin/admin-view"
import { CohortTable, FunnelPanel } from "@/components/admin/growth-panels"
import { Button } from "@/components/ui/button"
import { adminRange } from "@/lib/admin-range"
import { requireAdmin } from "@/server/admin"
import { getCohorts, getFunnelComparison, type CohortUnit } from "@/server/queries/growth"

export const metadata: Metadata = { title: "Activación y retención" }

function duration(hours: number) {
  if (hours < 1) return "menos de una hora"
  if (hours < 48) return `${Math.round(hours)} ${Math.round(hours) === 1 ? "hora" : "horas"} o menos`
  return `${Math.round(hours / 24)} días o menos`
}

export default async function ActivationPage({ searchParams }: PageProps<"/admin/activacion">) {
  await requireAdmin()
  const params = await searchParams
  const range = adminRange(params)
  const unit: CohortUnit = params.grupo === "mes" ? "mes" : "semana"
  const [{ current: funnel, previous }, cohorts] = await Promise.all([getFunnelComparison(range), getCohorts(unit)])
  const unitHref = (u: CohortUnit) => {
    const q = new URLSearchParams()
    if (typeof params.desde === "string") q.set("desde", range.desde)
    if (typeof params.hasta === "string") q.set("hasta", range.hasta)
    if (u === "mes") q.set("grupo", "mes")
    return `/admin/activacion${q.size ? `?${q}` : ""}`
  }
  return (
    <AdminView id="activacion" range={range}>
      <Block
        title="De la cuenta al primer pago"
        description={`Personas que crearon su cuenta ${range.label}. No cuenta las cuentas de prueba ni a los empleados invitados a un negocio.${
          funnel.hoursToFirstSale !== null ? ` La mitad de quienes vendieron anotó su primera venta en ${duration(funnel.hoursToFirstSale)}.` : ""
        }`}
      >
        {funnel.steps[0].count ? <FunnelPanel data={funnel} previous={previous} range={range} /> : <Empty>Nadie creó una cuenta en este período.</Empty>}
      </Block>
      <Block
        id="retencion"
        title="Cuántos siguen vendiendo"
        description="De quienes llegaron cada semana o mes, qué parte anotó ventas en los períodos siguientes. El recuadro punteado es el período en curso, que todavía puede subir."
        actions={
          <div className="flex gap-1.5">
            {(["semana", "mes"] as const).map((u) => (
              <Button key={u} size="sm" variant={unit === u ? "default" : "outline"} className="rounded-full" asChild>
                <Link href={unitHref(u)} scroll={false} prefetch={false} aria-current={unit === u ? "true" : undefined}>
                  {u === "mes" ? "Por mes" : "Por semana"}
                </Link>
              </Button>
            ))}
          </div>
        }
      >
        <CohortTable rows={cohorts} unit={unit} />
      </Block>
    </AdminView>
  )
}
