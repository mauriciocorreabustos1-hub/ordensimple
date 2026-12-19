import "server-only"
import { pointsTrend, rate, trend } from "@/lib/admin-goals"
import { ADMIN_TZ, adminRange } from "@/lib/admin-range"
import { formatMoney, formatNumber, formatPercent } from "@/lib/currency"
import { addDays, startOfWeek, toDateKey, zonedParts } from "@/lib/dates"
import { db } from "@/lib/db"
import { sendEmailBatch } from "@/lib/email"
import { ownerReportEmail } from "@/lib/email-templates"
import { ownerEmails } from "@/server/admin-emails"
import { ALERT_GROUPS, getAdminAlerts, type AlertGroup } from "@/server/queries/alerts"
import { CONVERSION_DAYS, getReactivationResults } from "@/server/queries/campaign-stats"
import { getFunnelComparison } from "@/server/queries/growth"
import { getIncome } from "@/server/queries/income"
import { getKpis, getMonthGoals, withRange } from "@/server/queries/kpis"

/** Días en que se puede mandar: el lunes, o el martes o miércoles si ese día la tarea no corrió. */
const SEND_DAYS = 3

/** El informe de la última semana completa, de lunes a domingo, con las mismas cifras del panel. */
export async function buildOwnerReport(now = new Date()) {
  const monday = startOfWeek(now, ADMIN_TZ)
  const range = adminRange({ desde: toDateKey(addDays(monday, -7, ADMIN_TZ), ADMIN_TZ), hasta: toDateKey(addDays(monday, -1, ADMIN_TZ), ADMIN_TZ) }, 7, now)
  const [{ series }, funnel, income, month, reminders, alerts] = await Promise.all([
    getKpis(range),
    getFunnelComparison(range, now),
    getIncome(range),
    getMonthGoals(now),
    getReactivationResults(adminRange({}, 30, now), now),
    getAdminAlerts(range, now),
  ])
  const clp = (n: number) => formatMoney(n, "CLP")
  const percent = (n: number | null) => (n === null ? "Sin datos" : formatPercent(n, 1))
  const { current, previous } = funnel
  const activation = rate(current.of.venta, current.of.cuenta)
  const count = (label: string, s: { total: number; previous: number }) => ({ label, value: formatNumber(s.total), change: trend(s.total, s.previous) })
  const written = reminders.reduce((n, r) => n + r.people, 0)
  const back = reminders.reduce((n, r) => n + r.converted, 0)
  const { goals, current: so } = month
  return ownerReportEmail({
    week: range.label,
    rows: [
      count("Cuentas nuevas", series.cuentas),
      { label: `De ellas, ya vendieron (${current.of.venta})`, value: percent(activation), change: pointsTrend(current.of.venta, current.of.cuenta, previous.of.venta, previous.of.cuenta) },
      count("Ventas anotadas", series.ventas),
      count("Empezaron a pagar", series.pagan),
      { label: "Cobrado", value: clp(series.cobrado.total), change: trend(series.cobrado.total, series.cobrado.previous, true) },
    ],
    today: `Hoy ${income.paying === 1 ? "paga 1 negocio" : `pagan ${formatNumber(income.paying)} negocios`}: ${clp(income.mrr)} al mes.`,
    goals: [
      goals.signups ? `Cuentas nuevas: ${formatNumber(so.cuenta)} de ${formatNumber(goals.signups)}` : "",
      goals.activation ? `Activación: ${percent(rate(so.venta, so.cuenta))}, la meta es ${formatPercent(goals.activation / 100, 1)}` : "",
      goals.conversion ? `Conversión a pago: ${percent(rate(so.pago, so.cuenta))}, la meta es ${formatPercent(goals.conversion / 100, 1)}` : "",
    ].filter(Boolean),
    reactivation: written
      ? `En 30 días se les recordó a ${formatNumber(written)} ${written === 1 ? "persona" : "personas"} y ${formatNumber(back)} ${back === 1 ? "hizo" : "hicieron"} lo que se les pedía en los ${CONVERSION_DAYS} días siguientes.`
      : "",
    alerts: (Object.keys(ALERT_GROUPS) as AlertGroup[]).filter((g) => g !== "despues").flatMap((g) => alerts.filter((a) => a.group === g)).slice(0, 5),
    path: withRange("/admin", range),
  })
}

/** Tarea diaria: cada lunes, el informe de la semana a los dueños del panel (ADMIN_EMAILS). Una sola vez por semana. */
export async function sendOwnerReport(now = new Date()) {
  const p = zonedParts(now, ADMIN_TZ)
  const weekday = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7
  if (weekday >= SEND_DAYS) return { fueraDeDia: true }
  const to = ownerEmails()
  if (!to.length) return { sinDestinatarios: true }
  const week = toDateKey(startOfWeek(now, ADMIN_TZ), ADMIN_TZ)
  const settings = await db.ownerReportSettings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} })
  if (!settings.enabled) return { apagado: true }
  // Se marca antes de enviar: si la tarea corre dos veces a la vez, solo una pasa.
  const { count } = await db.ownerReportSettings.updateMany({ where: { id: "default", enabled: true, OR: [{ lastWeek: null }, { lastWeek: { not: week } }] }, data: { lastWeek: week } })
  if (!count) return { yaEnviado: true }
  const release = () => db.ownerReportSettings.update({ where: { id: "default" }, data: { lastWeek: settings.lastWeek } })
  try {
    const email = await buildOwnerReport(now)
    const r = await sendEmailBatch(to.map((e) => ({ to: e, ...email })))
    if (!r.sent) throw new Error("el correo no salió")
    return { sent: r.sent, failed: r.failed }
  } catch (error) {
    // Queda para el intento de mañana.
    await release()
    throw error
  }
}
