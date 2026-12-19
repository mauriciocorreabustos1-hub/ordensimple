import "server-only"
import { adminRange, type AdminRange } from "@/lib/admin-range"
import { formatNumber } from "@/lib/currency"
import { mercadoPagoAccount } from "@/lib/mercadopago"
import { getNavCounts } from "@/server/queries/admin"
import { getSystemHealth } from "@/server/queries/control"
import { listCustomers } from "@/server/queries/customers"
import { listExpiredPlans } from "@/server/queries/expired-plans"
import { getActivationFunnel } from "@/server/queries/growth"
import { getIncome } from "@/server/queries/income"
import { withRange } from "@/server/queries/kpis"
import { getLicenseHealth } from "@/server/queries/licenses"
import { getReminderSegments, type ReminderSegment } from "@/server/queries/sales-reminders"
import { getReactivationSettings } from "@/server/reactivation"

/** En orden: lo que está fallando, los clientes a los que conviene mover y lo que puede esperar. */
export const ALERT_GROUPS = { urgente: "Resolver hoy", clientes: "Clientes por activar y recuperar", despues: "Cuando tengas un rato" } as const
export type AlertGroup = keyof typeof ALERT_GROUPS
export type AdminAlert = { group: AlertGroup; href: string; text: string; hint?: string; actions?: { href: string; label: string }[] }

const some = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`

/** Lo que conviene revisar, en el orden en que conviene hacerlo. Lo usan el Resumen y el informe semanal. */
export async function getAdminAlerts(range: AdminRange, now = new Date()): Promise<AdminAlert[]> {
  const week = adminRange({}, 7, now)
  const [counts, health, income, mpAccount, ml, reminders, expired, customers, arrived, reactivation] = await Promise.all([
    getNavCounts(),
    getSystemHealth(now),
    getIncome(range),
    mercadoPagoAccount(),
    getLicenseHealth(),
    getReminderSegments(now),
    listExpiredPlans(now),
    listCustomers({ page: 1 }, now),
    getActivationFunnel(week.from, week.to),
    getReactivationSettings(),
  ])
  const alerts: AdminAlert[] = []

  // ─── Resolver hoy ───
  const urgent = (a: Omit<AdminAlert, "group">) => alerts.push({ group: "urgente", ...a })
  if (!mpAccount.ok) urgent({ href: "/admin/sistema#cobros", text: `Mercado Pago no está conectado: ${mpAccount.reason}`, hint: "Nadie puede pagar su plan hasta que se conecte" })
  else if (mpAccount.test) urgent({ href: "/admin/sistema#cobros", text: "Mercado Pago tiene una cuenta de prueba: no cobra dinero real" })
  if (health.cronLate || (health.runs[0] && !health.runs[0].ok))
    urgent({
      href: "/admin/sistema",
      text: health.cronLate ? "La tarea diaria no corrió: pueden faltar correos y cobros por reanudar" : `La tarea diaria tuvo fallas: ${health.runs[0].failed.join(", ")}`,
    })
  if (counts.tickets) urgent({ href: "/admin/soporte", text: some(counts.tickets, "consulta espera tu respuesta", "consultas esperan tu respuesta") })
  if (counts.licenses) urgent({ href: "/admin/codigos", text: some(counts.licenses, "venta o código del Pro permanente para revisar", "ventas o códigos del Pro permanente para revisar") })
  if (ml.failing) urgent({ href: "/admin/codigos", text: "Mercado Libre no responde: las ventas pueden quedar sin código" })
  if (income.issues.length)
    urgent({
      href: "/admin/ingresos#conciliacion",
      text: some(income.issues.length, "cobro o plan no calza con su suscripción", "cobros o planes no calzan con su suscripción"),
      hint: "Actualízalos con Mercado Pago para ver qué pasó",
    })
  if (counts.errors) urgent({ href: "/admin/sistema#errores", text: some(counts.errors, "error en las últimas 24 horas", "errores en las últimas 24 horas") })

  // ─── Clientes: primero la plata que se puede perder, después quienes recién llegan ───
  const people = (a: Omit<AdminAlert, "group">) => alerts.push({ group: "clientes", ...a })
  if (customers.payingAtRisk)
    people({
      href: "/admin/clientes?riesgo=1",
      text: some(customers.payingAtRisk, "cliente que paga está en riesgo de irse", "clientes que pagan están en riesgo de irse"),
      hint: "Casi no anotan ventas: conviene escribirles antes de que cancelen",
    })
  if (expired.length) {
    const selling = expired.filter((e) => e.lastSaleAt && now.getTime() - e.lastSaleAt.getTime() <= 14 * 86_400_000).length
    people({
      href: "/admin/planes#vencidos",
      text: some(expired.length, "plan vencido", "planes vencidos"),
      hint: selling ? `${some(selling, "sigue vendiendo", "siguen vendiendo")}: son los más fáciles de recuperar` : "Recuérdales o regálales unos días para que vuelvan",
      actions: [
        { href: "/admin/planes?vencidos=aviso#vencidos", label: "Recordar" },
        { href: "/admin/planes?vencidos=oferta#vencidos", label: "Ofrecer descuento" },
      ],
    })
  }
  const [, setup, firstSale] = arrived.steps
  if (setup.stuck + firstSale.stuck) {
    const list = (step: string) => withRange(`/admin/usuarios?registro=periodo&paso=${step}&falta=1`, week)
    people({
      href: withRange("/admin/activacion", week),
      text: `${formatNumber(setup.stuck + firstSale.stuck)} de las ${some(arrived.of.cuenta, "persona que llegó", "personas que llegaron")} en los últimos 7 días todavía no ${setup.stuck + firstSale.stuck === 1 ? "vende" : "venden"}`,
      hint: "Los primeros días son los que deciden si alguien se queda: un mensaje personal ayuda",
      actions: [
        ...(setup.stuck ? [{ href: list("negocio"), label: `Sin configurar: ${setup.stuck}` }] : []),
        ...(firstSale.stuck ? [{ href: list("venta"), label: `Sin vender: ${firstSale.stuck}` }] : []),
      ],
    })
  }
  const groups = (
    [
      ["primera", "Nunca vendieron"],
      ["volver", "Dejaron de anotar"],
      ["configurar", "Sin configurar"],
    ] as [ReminderSegment, string][]
  ).flatMap(([key, label]) => (reminders[key].people.length ? [{ key, label, count: reminders[key].people.length }] : []))
  const waiting = groups.reduce((n, g) => n + g.count, 0)
  if (waiting)
    people({
      href: "/admin/reactivacion",
      text: some(waiting, "persona espera un recordatorio", "personas esperan un recordatorio"),
      hint: reactivation.enabled ? "Los automáticos están encendidos; desde aquí puedes adelantarlos" : "Los recordatorios automáticos están apagados: puedes encenderlos en Reactivación",
      actions: groups.map((g) => ({ href: `/admin/reactivacion?recordar=${g.key}`, label: `${g.label}: ${formatNumber(g.count)}` })),
    })

  // ─── Puede esperar ───
  if (!counts.licenses && ml.available < 5)
    alerts.push({ group: "despues", href: "/admin/codigos", text: ml.available ? `Quedan ${ml.available} códigos del Pro permanente` : "No quedan códigos del Pro permanente" })
  if (counts.unverified)
    alerts.push({ group: "despues", href: "/admin/correos#confirmar-correos", text: some(counts.unverified, "cuenta sin el enlace para confirmar su correo", "cuentas sin el enlace para confirmar su correo") })
  return alerts
}
