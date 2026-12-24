import { timingSafeEqual } from "node:crypto"
import { sendBusinessAlerts } from "@/server/business-alerts"
import { sendOnboardingNudges } from "@/server/onboarding-emails"
import { sendVerifyReminders } from "@/server/verify-reminders"
import { processReferralRewards } from "@/server/referrals"
import { resumeGiftPauses } from "@/server/billing"
import { retryFullAmounts } from "@/server/sellers"
import { runFixedExpenses } from "@/server/fixed-expenses"
import { cleanOldActivity } from "@/server/activity"
import { recordError } from "@/server/error-log"
import { db } from "@/lib/db"
import { mercadoLibre } from "@/server/mercadolibre"
import { retryMlDeliveries } from "@/server/ml-sales"
import { sendPlanReminders } from "@/server/plan-reminders"
import { runReactivation } from "@/server/reactivation"
import { sendOwnerReport } from "@/server/owner-report"

// Con muchos negocios, enviar los correos puede tomar varios minutos.
export const maxDuration = 300

/** Corre una parte de la tarea diaria; si falla, queda en el registro de errores (y te llega un correo) sin frenar las demás. */
async function step<T>(failed: string[], name: string, run: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await run()
  } catch (error) {
    failed.push(name)
    const message = error instanceof Error ? error.message : String(error)
    await recordError({ source: "servidor", message: `Tarea diaria (${name}): ${message}`, path: "/api/cron/diario", stack: error instanceof Error ? error.stack : undefined })
    return { error: message }
  }
}

// Vercel Cron llama esta ruta una vez al día (ver vercel.json) con el CRON_SECRET en la cabecera.
// Envía los correos de bienvenida y los avisos que cada negocio activó en Configuración.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const given = Buffer.from(request.headers.get("authorization") ?? "")
  const expected = Buffer.from(`Bearer ${secret}`)
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response(null, { status: 401 })
  }
  // Solo en desarrollo: ?ahora=2026-10-05T14:00:00Z para probar como si fuera otro día.
  const ahora = new URL(request.url).searchParams.get("ahora")
  const now = process.env.NODE_ENV !== "production" && ahora ? new Date(ahora) : new Date()
  const started = Date.now()
  const failed: string[] = []
  // Primero reactivar los cobros pausados como regalo: es lo que más importa que no se salte.
  const cobrosReanudados = await step(failed, "reanudar cobros", () => resumeGiftPauses(now))
  // Clientes de vendedores que ya pagaron su primer mes con descuento: subir al precio normal si quedó pendiente.
  const preciosNormales = await step(failed, "precio normal tras el primer mes", () => retryFullAmounts())
  // Antes de los avisos y resúmenes, para que ya cuenten los gastos de hoy.
  const gastosFijos = await step(failed, "gastos fijos", () => runFixedExpenses(now))
  const [bienvenida, avisos, verificacion, invitaciones, codigosMercadoLibre, planes] = await Promise.all([
    step(failed, "bienvenida", () => sendOnboardingNudges(now)),
    step(failed, "avisos", () => sendBusinessAlerts(now)),
    step(failed, "confirmar correo", () => sendVerifyReminders(now)),
    step(failed, "invitaciones", () => processReferralRewards(now)),
    // Ventas que quedaron sin código y mensajes que no salieron. En paralelo: si Mercado Libre tarda, no frena los correos.
    step(failed, "códigos de Mercado Libre", () => retryMlDeliveries(mercadoLibre, { retryDelaysMs: [0, 2_000] })),
    // El plan está por vencer (5 días antes) o vence hoy.
    step(failed, "planes por vencer", () => sendPlanReminders(now)),
  ])
  // Al final y por separado: mira a quién ya se le escribió hoy. Solo si está encendido en el panel.
  const reactivacion = await step(failed, "reactivación", () => runReactivation(now))
  const informeSemanal = await step(failed, "informe semanal", () => sendOwnerReport(now))
  const limpieza = await step(failed, "limpieza del historial", () => cleanOldActivity(now))
  // Para ver en el panel (Equipo y sistema) que corrió y cuánto demoró.
  await db.cronRun.create({ data: { ok: failed.length === 0, ms: Date.now() - started, failed } }).catch((e) => console.error("[cron] no se anotó", e))
  return Response.json({ gastosFijos, bienvenida, avisos, verificacion, invitaciones, cobrosReanudados, preciosNormales, codigosMercadoLibre, planes, reactivacion, informeSemanal, limpieza })
}
