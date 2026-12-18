import { Suspense } from "react"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { LegacyHash } from "@/components/admin/admin-nav"
import { AdminView } from "@/components/admin/admin-view"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ADMIN_TZ, adminRange, type AdminRange } from "@/lib/admin-range"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDate, formatDateTime } from "@/lib/dates"
import { mercadoPagoAccount } from "@/lib/mercadopago"
import { cn } from "@/lib/utils"
import { requireAdmin } from "@/server/admin"
import { getAdminStats, getNavCounts } from "@/server/queries/admin"
import { getSystemHealth } from "@/server/queries/control"
import { listCustomers } from "@/server/queries/customers"
import { listExpiredPlans } from "@/server/queries/expired-plans"
import { getIncome } from "@/server/queries/income"
import { getLicenseHealth } from "@/server/queries/licenses"
import { getReminderSegments } from "@/server/queries/sales-reminders"

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin()
  const range = adminRange(await searchParams)
  return (
    <AdminView id="resumen" range={range}>
      <LegacyHash />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:gap-10">
        <Suspense fallback={<Skeleton className="mx-auto h-[34rem] w-full max-w-sm xl:mx-0" />}>
          <Receipt range={range} />
        </Suspense>
        <div className="min-w-0 space-y-8 max-xl:order-first">
          <section className="space-y-3">
            <h2 className="font-semibold">Qué revisar</h2>
            <Suspense fallback={<Skeleton className="h-32 w-full rounded-xl" />}>
              <Alerts range={range} />
            </Suspense>
          </section>
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
            <Signups range={range} />
          </Suspense>
        </div>
      </div>
    </AdminView>
  )
}

/** El cierre: la foto de hoy arriba y lo que pasó en el período abajo, como una boleta. */
async function Receipt({ range }: { range: AdminRange }) {
  const [stats, income] = await Promise.all([getAdminStats(range), getIncome(range)])
  return (
    <div className="mx-auto w-full max-w-sm drop-shadow-[0_1px_2px_rgb(0_0_0/0.12)] xl:mx-0">
      <div className="receipt-edge bg-[#fbfaf6] px-6 pt-6 pb-10 font-mono text-[13px] leading-6 text-[#13201c]">
        <p className="text-center font-display text-base font-semibold tracking-tight">OrdenSimple</p>
        <p className="text-center text-xs text-[#13201c]/60">Cierre al {formatDateTime(new Date(), ADMIN_TZ)}</p>
        <Rule />
        <Line label="Entraron hoy" value={stats.usedToday} strong />
        <Line label="En 7 días" value={stats.used7} />
        <Line label="En 30 días" value={stats.used30} />
        <Rule />
        <Line label="Cuentas" value={stats.users} strong />
        <Line label="Negocios creados" value={stats.businesses} />
        <Line label="Vendieron en 30 días" value={stats.selling} />
        <Rule />
        <Line label="Negocios que pagan" value={income.kinds.PAYING} strong />
        <Line label="Pro permanente" value={income.kinds.LICENSE} />
        <Line label="Con plan regalado" value={income.kinds.GIFT} />
        <Line label="Dejaron de pagar" value={income.kinds.ENDING} />
        <Rule />
        <p className="text-center text-xs text-[#13201c]/60">{range.days === 1 ? "En el día elegido" : `En el período de ${formatNumber(range.days)} días`}</p>
        <Line label="Cuentas nuevas" value={stats.signups} />
        <Line label="Negocios nuevos" value={stats.newBusinesses} />
        <Line label="Ventas anotadas" value={stats.sales} />
        <Line label="Gastos anotados" value={stats.expenses} />
        <div className="mt-3 flex items-baseline justify-between border-t-2 border-double border-[#13201c]/45 pt-2">
          <span className="font-semibold">Cobrado</span>
          <span className="tabular font-display text-xl font-semibold">{formatMoney(income.collected.amount, "CLP")}</span>
        </div>
        {stats.tests ? (
          <p className="mt-4 text-center text-xs text-[#13201c]/60">
            No incluye {formatNumber(stats.tests)} {stats.tests === 1 ? "cuenta" : "cuentas"} de prueba.
          </p>
        ) : null}
      </div>
    </div>
  )
}

type Alert = { href: string; tone: "danger" | "warning"; text: string; hint?: string; actions?: { href: string; label: string }[] }
const some = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`

/** Lo que conviene mirar primero. */
async function Alerts({ range }: { range: AdminRange }) {
  const now = new Date()
  const [counts, health, income, mpAccount, ml, reminders, expired, customers] = await Promise.all([
    getNavCounts(),
    getSystemHealth(),
    getIncome(range),
    mercadoPagoAccount(),
    getLicenseHealth(),
    getReminderSegments(),
    listExpiredPlans(),
    listCustomers({ page: 1 }),
  ])
  const alerts: Alert[] = []
  if (counts.tickets) alerts.push({ href: "/admin/soporte", tone: "danger", text: some(counts.tickets, "consulta espera tu respuesta", "consultas esperan tu respuesta") })
  if (health.cronLate || (health.runs[0] && !health.runs[0].ok))
    alerts.push({
      href: "/admin/sistema",
      tone: "danger",
      text: health.cronLate ? "La tarea diaria no corrió: pueden faltar correos y cobros por reanudar" : `La tarea diaria tuvo fallas: ${health.runs[0].failed.join(", ")}`,
    })
  if (counts.errors) alerts.push({ href: "/admin/sistema#errores", tone: "danger", text: some(counts.errors, "error en las últimas 24 horas", "errores en las últimas 24 horas") })
  if (!mpAccount.ok) alerts.push({ href: "/admin/sistema#cobros", tone: "danger", text: `Mercado Pago no está conectado: ${mpAccount.reason}` })
  else if (mpAccount.test) alerts.push({ href: "/admin/sistema#cobros", tone: "danger", text: "Mercado Pago tiene una cuenta de prueba: no cobra dinero real" })
  if (ml.failing) alerts.push({ href: "/admin/codigos", tone: "danger", text: "Mercado Libre no responde: las ventas pueden quedar sin código" })
  if (counts.licenses)
    alerts.push({ href: "/admin/codigos", tone: "danger", text: some(counts.licenses, "venta o código del Pro permanente para revisar", "ventas o códigos del Pro permanente para revisar") })
  else if (ml.available < 5)
    alerts.push({ href: "/admin/codigos", tone: "warning", text: ml.available ? `Quedan ${ml.available} códigos del Pro permanente` : "No quedan códigos del Pro permanente" })
  if (income.issues.length)
    alerts.push({
      href: "/admin/ingresos#conciliacion",
      tone: "warning",
      text: some(income.issues.length, "cobro o plan no calza con su suscripción", "cobros o planes no calzan con su suscripción"),
      hint: "Actualízalos con Mercado Pago para ver qué pasó",
    })
  if (customers.payingAtRisk)
    alerts.push({
      href: "/admin/clientes?tipo=PAYING",
      tone: "warning",
      text: some(customers.payingAtRisk, "cliente que paga está en riesgo de irse", "clientes que pagan están en riesgo de irse"),
      hint: "Casi no anotan ventas: conviene escribirles antes de que cancelen",
    })
  if (counts.unverified)
    alerts.push({ href: "/admin/correos#confirmar-correos", tone: "warning", text: some(counts.unverified, "cuenta sin el enlace para confirmar su correo", "cuentas sin el enlace para confirmar su correo") })
  const never = reminders.primera.people.length
  if (never)
    alerts.push({
      href: "/admin/reactivacion",
      tone: "warning",
      text: some(never, "negocio nunca anotó una venta", "negocios nunca anotaron una venta"),
      hint: "Un recordatorio con el botón que abre Registrar venta suele bastar para que partan",
      actions: [{ href: "/admin/reactivacion?recordar=primera", label: "Recordar" }],
    })
  if (expired.length) {
    const selling = expired.filter((e) => e.lastSaleAt && now.getTime() - e.lastSaleAt.getTime() <= 14 * 86_400_000).length
    alerts.push({
      href: "/admin/planes#vencidos",
      tone: "warning",
      text: some(expired.length, "plan vencido", "planes vencidos"),
      hint: selling ? `${some(selling, "sigue vendiendo", "siguen vendiendo")}: son los más fáciles de recuperar` : "Recuérdales o regálales unos días para que vuelvan",
      actions: [
        { href: "/admin/planes?vencidos=aviso#vencidos", label: "Recordar" },
        { href: "/admin/planes?vencidos=oferta#vencidos", label: "Ofrecer descuento" },
      ],
    })
  }
  if (!alerts.length)
    return (
      <p className="flex items-center gap-2 rounded-xl border px-4 py-3 text-sm">
        <CheckCircle2 className="size-4 text-success" aria-hidden />
        Todo en orden: sin errores en las últimas 24 horas y Mercado Pago conectado.
      </p>
    )
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {alerts.map((a) => (
        <li key={a.href + a.text} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
          <span className={cn("size-2 shrink-0 rounded-full", a.tone === "danger" ? "bg-danger" : "bg-warning")} aria-hidden />
          <Link href={a.href} prefetch={false} className="min-w-0 flex-1 hover:underline">
            <span className="block font-medium">{a.text}</span>
            {a.hint ? <span className="block text-xs text-muted-foreground">{a.hint}</span> : null}
          </Link>
          {a.actions ? (
            <span className="flex flex-wrap gap-1.5 max-sm:w-full max-sm:pl-5">
              {a.actions.map((x) => (
                <Button key={x.href} variant="outline" size="sm" asChild>
                  <Link href={x.href} prefetch={false}>
                    {x.label}
                  </Link>
                </Button>
              ))}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

async function Signups({ range }: { range: AdminRange }) {
  const stats = await getAdminStats(range)
  const max = Math.max(1, ...stats.bars.map((b) => b.count))
  const short = (d: Date) => formatDate(d, ADMIN_TZ, { day: "numeric", month: "short" })
  const unit = stats.barDays === 1 ? "por día" : stats.barDays === 7 ? "por semana" : "cada 30 días"
  // Con muchas barras se rotula una de cada tantas, para que las fechas no se monten.
  const every = Math.ceil(stats.bars.length / 5)
  const total = some(stats.signups, "cuenta nueva", "cuentas nuevas")
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Cuentas nuevas {unit}</h2>
        <p className="text-sm text-muted-foreground">
          {total}. En los {formatNumber(range.days)} días anteriores: {formatNumber(stats.previousSignups)}
        </p>
      </div>
      <div className="rounded-xl border px-4 pt-5 pb-3">
        <div className="flex h-40 items-end gap-0.5 sm:gap-1" role="img" aria-label={`Cuentas nuevas ${unit}: ${total} ${range.label}`}>
          {stats.bars.map((b) => (
            <div key={b.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${short(b.from)}${stats.barDays > 1 ? ` al ${short(b.to)}` : ""}: ${b.count}`}>
              {stats.bars.length <= 31 ? <span className="tabular text-[11px] text-muted-foreground">{b.count || ""}</span> : null}
              <div className={cn("w-full max-w-8 rounded-sm", b.count ? "bg-primary/70" : "bg-primary/15")} style={{ height: `${b.count ? Math.max(6, (b.count / max) * 100) : 2}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-0.5 sm:gap-1" aria-hidden>
          {stats.bars.map((b, i) => (
            <span key={b.key} className="tabular relative h-4 min-w-0 flex-1 text-[11px] text-muted-foreground">
              {i % every === 0 ? <span className="absolute left-0 whitespace-nowrap">{short(b.from)}</span> : null}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

/** Una línea de la boleta: concepto, puntos y cifra. */
function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2", strong && "font-semibold")}>
      <span className="shrink-0">{label}</span>
      <span className="min-w-4 flex-1 -translate-y-1 border-b border-dotted border-[#13201c]/30" aria-hidden />
      <span className="tabular">{formatNumber(value)}</span>
    </div>
  )
}

function Rule() {
  return <div className="my-2.5 border-t border-dashed border-[#13201c]/25" aria-hidden />
}
