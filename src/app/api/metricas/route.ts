import { timingSafeEqual } from "node:crypto"
import { adminRange } from "@/lib/admin-range"
import { getAdminStats } from "@/server/queries/admin"
import { getIncome } from "@/server/queries/income"
import { businessesWith } from "@/server/queries/kpis"

export const dynamic = "force-dynamic"
export const maxDuration = 30

// Totales para el panel de ORFEX GROUP. Usa los mismos cálculos de /admin, sin cuentas de prueba, y nunca entrega
// datos de personas ni de negocios. Exige METRICAS_TOKEN (solo en Vercel) en la cabecera X-Metricas-Clave.
export async function GET(request: Request) {
  const expected = Buffer.from(process.env.METRICAS_TOKEN ?? "")
  const given = Buffer.from(request.headers.get("x-metricas-clave") ?? "")
  if (expected.length < 32 || given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response(null, { status: 401 })
  const range = adminRange({})
  const [stats, income, nuevos] = await Promise.all([getAdminStats(), getIncome(range), businessesWith("nuevos", range)])
  return Response.json(
    {
      usuarios: stats.users,
      usuarios_30d: stats.used30,
      cuentas: stats.businesses,
      activas_30d: stats.selling,
      nuevas_30d: nuevos.size,
      pagando: income.paying,
      mrr: income.mrr,
      ingresos_30d: income.last30.amount,
      bajas_30d: income.lost,
      // Sin base (nadie pagaba al empezar el período) no hay tasa que informar.
      ...(income.churn === null ? {} : { churn_30d: Math.round(income.churn * 1000) / 10 }),
    },
    { headers: { "Cache-Control": "no-store" } },
  )
}
