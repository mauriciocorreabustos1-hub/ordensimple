import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import {
  CalendarClock,
  CalendarDays,
  ChevronRight,
  Globe,
  Crown,
  Landmark,
  Radar,
  Receipt,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InstallCard } from "@/components/app/install-app"
import { StatCard, STAT_GROUP } from "@/components/app/stat-card"
import { MonthReceipt } from "@/components/dashboard/month-receipt"
import { HealthCard } from "@/components/dashboard/health-card"
import { QuickButtons } from "@/components/dashboard/quick-buttons"
import { TodayPanel } from "@/components/dashboard/today-panel"
import { SalesExpensesChart } from "@/components/dashboard/sales-expenses-chart"
import { WelcomeToast } from "@/components/dashboard/welcome-toast"
import { businessHealth, salesForGoal } from "@/lib/calculations"
import { formatMoney } from "@/lib/currency"
import { MoneyStrip } from "@/components/dashboard/money-strip"
import { previousPeriod } from "@/lib/period"
import { getMoneySummary } from "@/server/queries/money"
import { parseRange } from "@/server/queries/records"
import { formatDate, formatTime, greeting, monthName, zonedParts } from "@/lib/dates"
import { daysUntil, formatDueDate, ppmAmount, vatDueDate, vatInfo } from "@/lib/vat"
import { getDashboardData } from "@/server/queries/dashboard"
import { roundForecast } from "@/lib/forecast"
import { getInsights } from "@/server/queries/insights"
import { getDebtors, getOverdueDebtors } from "@/server/queries/fiado"
import { getIncomeStatement, getYearSummary } from "@/server/queries/results"
import { payablesDueBefore } from "@/server/queries/payables"
import { getRadar } from "@/server/queries/radar"
import { addDays, startOfDay, startOfMonth, toMonthKey } from "@/lib/dates"
import { getCashForecast, getCashOnHand, getCashOutlook } from "@/server/queries/cashflow"
import { getBranchComparison } from "@/server/queries/branches"
import { RecentActivity } from "@/components/dashboard/recent-activity"
import { getRecentActivity } from "@/server/queries/recent-activity"
import { PrivateText } from "@/components/app/private-text"
import { BranchesWidget, CashForecastWidget, GoalWidget, LiquidityStrip, UpcomingPayments } from "@/components/dashboard/plan-widgets"
import { CustomizeDashboard, PrivacyToggle } from "@/components/dashboard/dashboard-controls"
import { WIDGET_IDS, type DashboardWidget } from "@/lib/dashboard-widgets"
import { MyGoalCard } from "@/components/dashboard/my-goal-card"
import { businessProfile, isServiceBusiness } from "@/lib/business-kind"
import { commissionOf, salesByMember } from "@/server/queries/team"
import { InsightsCard } from "@/components/dashboard/insights-card"
import { canUseFeature, memberLimit, PLANS, PLANS_ENFORCED, checkoutPath } from "@/lib/plans"
import { can } from "@/lib/roles"
import { requireBusiness } from "@/server/session"
import { db } from "@/lib/db"
import { FirstSteps, type FirstStep } from "@/components/dashboard/first-steps"
import { LinksPromo } from "@/components/dashboard/links-promo"
import { BusinessLogo } from "@/components/app/business-logo"

export const metadata: Metadata = { title: "Inicio" }

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireBusiness()
  const params = await searchParams
  const now = new Date()
  // Los empleados ven solo lo de hoy para registrar; las ganancias y comparaciones son del dueño.
  const showFinances = can(ctx.role, "finances:view")
  // Novedad de Links: solo a quien puede crear la página y todavía no la tiene.
  const showLinksPromo = can(ctx.role, "settings:manage") && !(await db.linkPage.findUnique({ where: { businessId: ctx.businessId }, select: { id: true } }))
  const showTips = showFinances && !ctx.settings.easyMode && canUseFeature(ctx.business.plan, "tips")
  // Lo que te deben, el IVA del mes y la utilidad (estado de resultados) para el dueño o administrador.
  const showMoneyBox = showFinances && !ctx.settings.easyMode
  const showFiado = showMoneyBox && canUseFeature(ctx.business.plan, "customers")
  const showResults = showMoneyBox && canUseFeature(ctx.business.plan, "results") && can(ctx.role, "reports:view")
  const vat = vatInfo(ctx.business.country)
  const chargesVat = Boolean(vat && ctx.settings.chargesVat)
  const today = zonedParts(now, ctx.timezone)
  const showPayables = showFinances && canUseFeature(ctx.business.plan, "suppliers") && can(ctx.role, "suppliers:manage")
  const hasGoal = Boolean(ctx.member.monthlyGoal || ctx.member.commissionRate)
  const nextMonth = startOfMonth(now, ctx.timezone, 1)
  const showAgenda =
    canUseFeature(ctx.business.plan, "agenda") &&
    (isServiceBusiness(ctx.business.type) || (await db.product.count({ where: { businessId: ctx.businessId, isService: true } })) > 0)
  // Las secciones escondidas tampoco se calculan.
  const hidden = new Set(ctx.member.hiddenWidgets)
  const show = (id: DashboardWidget) => !hidden.has(id)
  const canCash = showMoneyBox && canUseFeature(ctx.business.plan, "cashflowPlus")
  const showCash = canCash && show("caja")
  const [data, insights, debts, year, payables, webOrders, mine, agendaToday, radar, goal, cash, outlook, overdue, branches, firstSale, activity] = await Promise.all([
    getDashboardData(ctx.businessId, ctx.timezone, now),
    showTips ? getInsights(ctx.businessId, ctx.timezone, ctx.currency, now) : Promise.resolve([]),
    showFiado ? getDebtors(ctx.businessId) : Promise.resolve(null),
    showResults
      ? getYearSummary(ctx.businessId, today.year, today.month, ctx.timezone, chargesVat ? vat!.rate : null)
      : Promise.resolve(null),
    showPayables ? payablesDueBefore(ctx.businessId, addDays(startOfDay(now, ctx.timezone), 8, ctx.timezone)) : Promise.resolve([]),
    ctx.business.storeSlug && canUseFeature(ctx.business.plan, "store")
      ? db.webOrder.count({ where: { businessId: ctx.businessId, status: "NEW" } })
      : Promise.resolve(0),
    hasGoal ? salesByMember(ctx.businessId, startOfMonth(now, ctx.timezone), nextMonth).then((m) => m.get(ctx.user.id)) : Promise.resolve(undefined),
    showAgenda
      ? db.appointment.findMany({
          where: {
            businessId: ctx.businessId,
            startAt: { gte: startOfDay(now, ctx.timezone), lt: addDays(startOfDay(now, ctx.timezone), 1, ctx.timezone) },
            status: { notIn: ["CANCELLED", "NO_SHOW"] },
            // Los empleados ven sus citas y las sin asignar; el dueño, todas.
            ...(showFinances ? {} : { OR: [{ staffId: ctx.user.id }, { staffId: null }] }),
          },
          select: { startAt: true, endAt: true, customerName: true, serviceName: true, status: true },
          orderBy: { startAt: "asc" },
        })
      : Promise.resolve([]),
    showFinances
      ? getRadar({ businessId: ctx.businessId, timezone: ctx.timezone, currency: ctx.currency, plan: ctx.business.plan, fiadoDays: ctx.settings.fiadoDays }, now)
      : Promise.resolve(null),
    showFinances && !ctx.settings.easyMode
      ? db.goal.findUnique({ where: { businessId_month: { businessId: ctx.businessId, month: toMonthKey(now, ctx.timezone) } }, select: { targetProfit: true, marginPct: true, fixedCosts: true } })
      : Promise.resolve(null),
    showCash ? getCashOnHand(ctx.businessId, ctx.settings) : Promise.resolve(null),
    showCash ? getCashOutlook(ctx, now) : Promise.resolve(null),
    showCash ? getOverdueDebtors(ctx.businessId, ctx.settings.fiadoDays, now) : Promise.resolve([]),
    showFinances && !ctx.settings.easyMode ? getBranchComparison(ctx.user.id, now) : Promise.resolve(null),
    showFinances ? db.sale.findFirst({ where: { businessId: ctx.businessId }, orderBy: { date: "asc" }, select: { date: true } }) : Promise.resolve(null),
    showMoneyBox && show("actividad") ? getRecentActivity(ctx.businessId, ctx.timezone, ctx.currency) : Promise.resolve([]),
  ])
  const cashForecast = outlook ? await getCashForecast(ctx, outlook, cash, now) : null
  // Los pagos a proveedores ya tienen su línea en el mismo recuadro; y lo que dice el radar no se repite en los consejos.
  const radarAlerts = (radar?.alerts ?? []).filter((a) => a.kind !== "pagos" || a.id === "caja-corta" || !payables.length)
  const kinds = new Set(radarAlerts.map((a) => a.kind))
  const tips = insights.filter((i) => !((i.id === "sales-down" && kinds.has("ventas")) || (i.id === "low-margin" && kinds.has("margen")) || (i.id === "reorder" && kinds.has("stock"))))
  // Agenda de hoy (negocios de servicios): cuántas citas quedan y cuál es la próxima.
  const pendingToday = agendaToday.filter((a) => a.status !== "DONE")
  const nextUp = pendingToday.find((a) => a.endAt > now)
  const agendaCard = showAgenda ? (
    <Link href="/dashboard/agenda" className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/40">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <CalendarDays className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {agendaToday.length ? `Hoy: ${agendaToday.length} cita${agendaToday.length === 1 ? "" : "s"}${agendaToday.length - pendingToday.length ? ` · ${agendaToday.length - pendingToday.length} cobrada${agendaToday.length - pendingToday.length === 1 ? "" : "s"}` : ""}` : "Hoy no tienes citas"}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {nextUp
            ? `Próxima: ${formatTime(nextUp.startAt, ctx.timezone)} · ${nextUp.customerName} (${nextUp.serviceName})`
            : agendaToday.length
              ? "Ya no quedan citas por atender hoy."
              : "Toca para agendar una."}
        </span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" />
    </Link>
  ) : null
  // Meta y comisión del mes de quien usa la app (las fija el dueño en Reportes → Tu equipo).
  const myNet = mine?.net ?? 0
  const goalCard = hasGoal ? (
    <MyGoalCard
      net={myNet}
      goal={ctx.member.monthlyGoal}
      rate={ctx.member.commissionRate}
      commission={commissionOf(myNet, ctx.member.commissionRate)}
      currency={ctx.currency}
      month={monthName(now, ctx.timezone)}
      daysLeft={Math.max(0, Math.round((nextMonth.getTime() - startOfDay(now, ctx.timezone).getTime()) / 86_400_000))}
    />
  ) : null
  const webOrdersBanner = webOrders ? (
    <Link
      href="/dashboard/pedidos"
      className="flex items-center gap-3 rounded-2xl border-2 border-primary/40 bg-primary/5 p-4 hover:bg-primary/10"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
        <Globe className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {webOrders === 1 ? "Tienes 1 pedido web nuevo" : `Tienes ${webOrders} pedidos web nuevos`}
        </span>
        <span className="block text-sm text-muted-foreground">Confírmalo por WhatsApp y regístralo como venta.</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" />
    </Link>
  ) : null
  const latePayables = payables.filter((p) => p.dueDate < startOfDay(now, ctx.timezone))
  const overduePayables = latePayables.length
  const payablesTotal = (overduePayables ? latePayables : payables).reduce((sum, p) => sum + p.amount, 0)
  // Si el radar ya avisa que esta semana no alcanza, aquí solo se agrega lo atrasado.
  const showPayablesLine = overduePayables > 0 || (payables.length > 0 && !radarAlerts.some((a) => a.id === "caja-corta"))
  const thisMonth = year?.rows[today.month - 1] ?? null
  const vatDue = vatDueDate(today.year, today.month, ctx.settings.vatDueDay, ctx.timezone, ctx.business.country)
  // En Chile el F29 junta el IVA, el PPM y la retención de las boletas de honorarios.
  const ppm = thisMonth && ctx.business.country === "CL" ? ppmAmount(thisMonth.s.netSales, ctx.settings.ppmRate) : 0
  const withholding = thisMonth?.s.withholding ?? 0
  const f29 = (thisMonth?.vatToPay ?? 0) + ppm + withholding
  const vatDaysLeft = daysUntil(vatDue, now, ctx.timezone)
  const money = (n: number) => formatMoney(n, ctx.currency)
  const easy = ctx.settings.easyMode
  // Ventas, cobrado, gastos, flujo y utilidad del período elegido (en Gratis, desde el mes anterior).
  const text = (v: unknown) => (typeof v === "string" ? v : undefined)
  let range = parseRange({ desde: text(params.desde), hasta: text(params.hasta) }, ctx.timezone, now)
  const oldest = startOfMonth(now, ctx.timezone, -1)
  const limited = !canUseFeature(ctx.business.plan, "history") && range.from < oldest
  if (limited) range = parseRange({}, ctx.timezone, now)
  const before = previousPeriod(range.from, range.to, ctx.timezone, now)
  const vatRate = chargesVat ? vat!.rate : null
  const strip = showMoneyBox ? await Promise.all([getMoneySummary(ctx.businessId, range.from, range.to, vatRate, showResults), getMoneySummary(ctx.businessId, before.from, before.to, vatRate, showResults)]) : null
  // La cuenta del mes, de lo vendido a la utilidad, hasta hoy (con la misma regla que Resultados).
  const statement = showResults ? (await getIncomeStatement(ctx.businessId, startOfMonth(now, ctx.timezone), addDays(startOfDay(now, ctx.timezone), 1, ctx.timezone), vatRate)).statement : null
  const shortDay = (d: Date) => formatDate(d, ctx.timezone, { day: "numeric", month: "short" })
  const beforeLast = new Date(before.to.getTime() - 1)
  // Si la primera venta es posterior al inicio del período anterior, ese período está incompleto y el % engañaría.
  const partialSince = firstSale && firstSale.date >= addDays(before.from, 1, ctx.timezone) && firstSale.date < range.from ? shortDay(firstSale.date) : null
  const compareLabel = shortDay(before.from) === shortDay(beforeLast) ? `que el ${shortDay(before.from)}` : `que del ${shortDay(before.from)} al ${shortDay(beforeLast)}`
  // Primeros pasos: para el dueño o administrador, hasta que el negocio quede andando.
  const counts = showFinances
    ? await db.business.findUnique({
        where: { id: ctx.businessId },
        select: { createdAt: true, products: { where: { cost: { gt: 0 } }, select: { id: true }, take: 1 }, _count: { select: { products: true, sales: true, expenses: true, cashClosings: true, members: true } } },
      })
    : null
  const firstSteps: FirstStep[] | null = counts
    ? (
        [
        {
          key: "datos",
          label: "Completa los datos de tu negocio",
          hint: "Tu rubro, para adaptar la app a tu negocio.",
          done: Boolean(ctx.business.type),
          href: "/dashboard/configuracion",
        },
        {
          key: "producto",
          label: "Agrega tu primer producto o servicio",
          hint: "Con su nombre y su precio.",
          done: counts._count.products > 0,
          href: "/dashboard/productos",
        },
        {
          key: "costo",
          label: "Anota cuánto te cuesta lo que vendes",
          hint: "Así ves tu ganancia real y te avisamos si vendes con poco margen.",
          done: counts.products.length > 0,
          href: "/dashboard/productos",
        },
        {
          key: "venta",
          label: "Registra tu primera venta",
          hint: "Con el botón verde, o escaneando.",
          done: counts._count.sales > 0,
          action: "sale",
        },
        { key: "gasto", label: "Anota un gasto", hint: "Arriendo, luz, mercadería…", done: counts._count.expenses > 0, action: "expense" },
        {
          key: "caja",
          label: "Cierra la caja al final del día",
          hint: "Cuenta el efectivo y mira si cuadra.",
          done: counts._count.cashClosings > 0,
          href: "/dashboard/caja",
        },
        {
          key: "equipo",
          label: "Invita a tu equipo",
          hint: "Si alguien más vende contigo.",
          done: counts._count.members > 1,
          href: "/dashboard/configuracion?seccion=equipo",
        },
      ] as FirstStep[]
      ).filter(
        (s) =>
          // Solo para negocios nuevos que venden productos: a los demás no les reabre la lista.
          (s.key !== "costo" || (!businessProfile(ctx.business.type).servicesOnly && now.getTime() - counts.createdAt.getTime() < 30 * 86_400_000)) &&
          (s.key !== "caja" || canUseFeature(ctx.business.plan, "cashClose")) &&
          (s.key !== "equipo" || memberLimit(ctx.business.plan, ctx.business.extraMembers) > 1),
      )
    : null

  const health = businessHealth({
    sales: data.last30.sales,
    expenses: data.last30.expenses,
    prevSales: data.prev30.sales,
  })

  const daysWithoutSales = data.lastSaleAt ? Math.floor((now.getTime() - data.lastSaleAt.getTime()) / 86_400_000) : null

  const currentMonth = monthName(now, ctx.timezone)
  // Las secciones que su plan y su modo de uso permiten elegir.
  const available = (
    [
      ["atender", true],
      ["caja", canCash],
      ["dinero", Boolean(strip)],
      ["cuenta", !easy],
      ["meta", !easy],
      ["impuestos", Boolean(chargesVat && thisMonth)],
      ["sucursales", Boolean(branches)],
      ["consejos", showTips],
      ["actividad", !easy],
      ["graficos", !easy],
    ] as [DashboardWidget, boolean][]
  )
    .filter(([, on]) => on)
    .map(([id]) => id)
  const goalSales = goal ? salesForGoal(goal.targetProfit, goal.fixedCosts ?? 0, goal.marginPct ?? 30) : null
  const daysLeftInMonth = Math.max(1, Math.round((nextMonth.getTime() - startOfDay(now, ctx.timezone).getTime()) / 86_400_000))
  const monthForecast = radar?.forecast?.sales ? roundForecast(radar.forecast.sales.total) : null

  const taxCard =
    chargesVat && thisMonth && show("impuestos") ? (
        <LinkCard
          href="/dashboard/resultados"
          icon={Landmark}
          label={ppm > 0 || withholding > 0 ? "F29 acumulado (aprox.)" : `${vat!.label} acumulado (aprox.)`}
          value={money(f29)}
          tone="text-primary"
          hint={
            f29 > 0
              ? `${ppm > 0 || withholding > 0 ? `${vat!.label} ${money(thisMonth.vatToPay)}${ppm > 0 ? ` + PPM ${money(ppm)}` : ""}${withholding > 0 ? ` + retención ${money(withholding)}` : ""}; ` : ""}vence el ${formatDueDate(vatDue, ctx.timezone)}, faltan ${vatDaysLeft} días`
              : thisMonth.carryOut > 0
                ? `Por ahora no te toca pagar: tienes ${money(thisMonth.carryOut)} a favor`
                : "Este mes, por ahora, no te toca pagar"
          }
        />
    ) : null
  const side = show("meta") || Boolean(taxCard)

  if (!showFinances) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            {greeting(now, ctx.timezone)}, {ctx.user.name.split(" ")[0]}
          </p>
          <h1 className="font-display flex items-center gap-3 text-2xl font-semibold tracking-tight md:text-[2rem] md:leading-tight">
            {ctx.business.logoUpdatedAt ? (
              <BusinessLogo
                businessId={ctx.businessId}
                name={ctx.business.name}
                logoUpdatedAt={ctx.business.logoUpdatedAt}
                className="size-11 rounded-xl border"
              />
            ) : null}
            <span className="min-w-0">{ctx.business.name}</span>
          </h1>
        </div>
        <QuickButtons />
        {agendaCard}
        {webOrdersBanner}
        {goalCard}
        <section aria-labelledby="hoy" className="space-y-3" data-tour="cuenta-hoy">
          <h2 id="hoy" className="text-base font-semibold">
            Hoy en el negocio
          </h2>
          <div className={`grid gap-3 ${STAT_GROUP} sm:grid-cols-2`}>
            <StatCard
              label="Ventas hoy"
              value={money(data.today.sales)}
              icon={ShoppingBag}
              tone="sales"
              size="lg"
              hint={data.today.salesCount === 1 ? "1 venta registrada" : `${data.today.salesCount} ventas registradas`}
            />
            <StatCard label="Gastos hoy" value={money(data.today.expenses)} icon={Receipt} tone="expenses" size="lg" />
          </div>
        </section>
        <p className="text-center text-sm text-muted-foreground">
          Anota cada venta y gasto apenas ocurra. Al cerrar el día, haz el{" "}
          <Link href="/dashboard/caja" className="text-primary hover:underline">
            cierre de caja
          </Link>
          .
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6" data-enter data-private>
      <Suspense>
        <WelcomeToast />
      </Suspense>

      <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {greeting(now, ctx.timezone)}, {ctx.user.name.split(" ")[0]}
        </p>
        <h1 className="font-display flex items-center gap-3 text-2xl font-semibold tracking-tight md:text-[2rem] md:leading-tight">
          {ctx.business.logoUpdatedAt ? (
            <BusinessLogo
              businessId={ctx.businessId}
              name={ctx.business.name}
              logoUpdatedAt={ctx.business.logoUpdatedAt}
              className="size-11 rounded-xl border"
            />
          ) : null}
          <span className="min-w-0">{ctx.business.name}</span>
        </h1>
      </div>
        <div className="flex gap-2">
          <PrivacyToggle />
          <CustomizeDashboard hidden={WIDGET_IDS.filter((id) => hidden.has(id))} available={available} />
        </div>
      </div>

      <TodayPanel
        resultLabel={"Hoy, ventas menos gastos"}
        result={money(data.today.profit)}
        sales={money(data.today.sales)}
        salesNote={data.today.salesCount === 1 ? "1 venta" : `${data.today.salesCount} ventas`}
        expenses={money(data.today.expenses)}
        empty={!data.today.sales && !data.today.expenses ? "Todavía no anotas ventas ni gastos. Cuando registres una venta, aquí verás tus ventas menos tus gastos del día." : null}
      />

      {/* Cómo va el negocio y lo que hay que atender, juntos en un solo recuadro, del más urgente al menos. */}
      {show("atender") ? (
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {/* "Vas bien" sobre un aviso urgente se contradice: ahí mandan los avisos. */}
        {health.status !== "good" || !(overduePayables || (cash !== null && cashForecast?.expected.short) || radarAlerts.some((a) => a.level === "urgente")) ? (
          <HealthCard health={health} className="rounded-none border-x-0 border-t-0 bg-transparent last:border-b-0" />
        ) : null}
        {daysWithoutSales !== null && daysWithoutSales >= 3 ? (
          <div className="flex items-center gap-2.5 px-4 py-3 text-sm">
            <CalendarClock className="size-4 shrink-0 text-warning" />
            No has registrado ventas durante {daysWithoutSales} días. Si vendiste, anótalo para que tus números estén al día.
          </div>
        ) : null}

        {/* Las tres cosas que más conviene atender hoy; cada una lleva a donde se resuelve. */}
        {radarAlerts.slice(0, 3).map((a) => (
          <Link key={a.id} href={a.href} className={`flex items-center gap-2.5 px-4 py-3 text-sm transition-colors hover:bg-accent/40 ${a.level === "urgente" ? "bg-danger/5" : ""}`}>
            <Radar className={`size-4 shrink-0 ${a.level === "urgente" ? "text-danger" : "text-warning"}`} />
            <span className="min-w-0 flex-1 font-medium text-pretty"><PrivateText>{a.title}</PrivateText></span>
            <span className="shrink-0 text-primary max-sm:hidden">{a.action}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
        {showPayablesLine ? (
          <Link
            href="/dashboard/proveedores#pagos"
            className={`flex items-center gap-2.5 px-4 py-3 text-sm transition-colors hover:bg-accent/40 ${overduePayables ? "bg-danger/5" : ""}`}
          >
            <CalendarClock className={`size-4 shrink-0 ${overduePayables ? "text-danger" : "text-warning"}`} />
            <span className="flex-1">
              {overduePayables
                ? `Tienes ${overduePayables} pago${overduePayables === 1 ? "" : "s"} a proveedores atrasado${overduePayables === 1 ? "" : "s"}.`
                : `Esta semana vence${payables.length === 1 ? "" : "n"} ${payables.length} pago${payables.length === 1 ? "" : "s"} a proveedores.`}{" "}
              Total: <strong className="tabular">{money(payablesTotal)}</strong>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ) : null}
        {radarAlerts.length ? (
          <Link href="/dashboard/radar" className="block px-4 py-2.5 text-sm font-medium text-primary hover:bg-accent/40">
            {radarAlerts.length > 3 ? `Ver ${radarAlerts.length - 3} ${radarAlerts.length === 4 ? "aviso más" : "avisos más"} en OrdenRadar` : "Ver el detalle en OrdenRadar"}
          </Link>
        ) : null}
      </div>
      ) : null}

      {outlook ? (
        <section aria-labelledby="caja" className="space-y-3">
          <h2 id="caja" className="font-display text-lg font-semibold tracking-tight">
            Tu caja y lo que viene
          </h2>
          <LiquidityStrip cash={cash} outlook={outlook} overdue={{ total: overdue.reduce((sum, d) => sum + d.overdue, 0), count: overdue.length }} fiadoDays={ctx.settings.fiadoDays} money={money} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <UpcomingPayments payments={outlook.payables} now={now} timezone={ctx.timezone} money={money} />
            <CashForecastWidget forecast={cashForecast} timezone={ctx.timezone} money={money} />
          </div>
        </section>
      ) : null}

      {strip && show("dinero") ? (
        <MoneyStrip
          current={strip[0]}
          previous={strip[1]}
          desde={range.desde}
          hasta={range.hasta}
          timezone={ctx.timezone}
          money={money}
          compareLabel={compareLabel}
          cashflow={canUseFeature(ctx.business.plan, "cashflow")}
          results={showResults}
          planHref="/dashboard/plan"
          limited={limited}
          vatLabel={chargesVat ? vat!.label : null}
          receivables={debts && !outlook ? { total: debts.total, count: debts.count } : null}
          partialSince={partialSince}
        />
      ) : null}

      {firstSteps ? (
        <FirstSteps businessId={ctx.businessId} steps={firstSteps} fresh={Boolean(counts && now.getTime() - counts.createdAt.getTime() < 30 * 86_400_000)} />
      ) : null}
      {showLinksPromo ? <LinksPromo businessId={ctx.businessId} /> : null}
      <InstallCard />


      {PLANS_ENFORCED && ctx.business.plan === "FREE" && ctx.role === "OWNER" && PLANS.PRO.monthlyPrice ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/40 px-4 py-3 text-sm">
          <span className="flex items-center gap-2">
            <Crown className="size-4 shrink-0 text-warning" />
            Estás en el plan Gratis. Con Pro ({formatMoney(PLANS.PRO.monthlyPrice, "CLP")} al mes) ves tu utilidad estimada y tu F29, el flujo
            de caja con lo que viene, todo tu historial, merma y vencidos, y vendes escaneando sin parar.
          </span>
          <Link href={checkoutPath("pro")} className="shrink-0 font-medium text-primary hover:underline">
            Pasar a Pro
          </Link>
        </div>
      ) : null}


        {agendaCard}
        {webOrdersBanner}
        {goalCard}

      {/* La boleta del mes explica la utilidad renglón por renglón; al lado, la meta y el impuesto. */}
      {!easy && (show("cuenta") || side) ? (
        <div className={`grid items-start gap-8 ${show("cuenta") && side ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]" : ""}`}>
          {show("cuenta") ? (
            <MonthReceipt
              title={`La cuenta de ${currentMonth}`}
              subtitle={`${ctx.business.name}, del 1 al ${today.day}`}
              positive={(statement?.profit ?? data.month.profit) >= 0}
              empty={!data.month.sales && !data.month.expenses ? "Este mes todavía no hay ventas ni gastos anotados. Cuando registres el primero, aquí verás la cuenta." : null}
              lines={
                statement
                  ? [
                      { label: "Vendiste", value: money(statement.sales) },
                      ...(statement.salesVat ? [{ label: `${vat!.label} de tus ventas`, value: money(statement.salesVat), minus: true }] : []),
                      ...(statement.costOfSales ? [{ label: "Costo de lo vendido", value: money(statement.costOfSales), minus: true }] : []),
                      ...(statement.operatingExpenses ? [{ label: "Otros gastos", value: money(statement.operatingExpenses), minus: true }] : []),
                      ...(statement.waste ? [{ label: "Merma", value: money(statement.waste), minus: true }] : []),
                    ]
                  : [
                      { label: "Vendiste", value: money(data.month.sales) },
                      { label: "Gastaste", value: money(data.month.expenses), minus: true },
                    ]
              }
              result={statement ? { label: "Utilidad", value: money(statement.profit) } : { label: "Ventas menos gastos", value: money(data.month.profit) }}
              footnote={
                !data.month.sales && !data.month.expenses ? null : !statement ? (
                  "No es tu utilidad: falta descontar el costo de la mercadería que vendiste y los impuestos."
                ) : statement.costMethod === "none" ? (
                  <>
                    Falta el costo de lo que vendes, así que tu utilidad real es menor.{" "}
                    <Link href="/dashboard/productos" className="font-medium text-primary hover:underline">
                      Anotar costos
                    </Link>
                  </>
                ) : statement.purchasesToInventory > 0 ? (
                  <PrivateText>{`Compraste ${money(statement.purchasesToInventory)} en mercadería${chargesVat ? ` (sin ${vat!.label})` : ""}. No se resta aquí porque pasa a ser costo cuando la vendes.`}</PrivateText>
                ) : null
              }
            />
          ) : null}
          {side ? (
            <div className="space-y-4">
              {show("meta") ? (
                <GoalWidget
                  goal={goal && goalSales?.ok ? { targetProfit: goal.targetProfit, salesNeeded: goalSales.monthly } : null}
                  sold={data.month.sales}
                  forecast={monthForecast}
                  profit={statement && statement.costMethod !== "none" ? statement.profit : null}
                  projectedProfit={showResults && radar?.forecast?.profit != null ? roundForecast(radar.forecast.profit) : null}
                  daysLeft={daysLeftInMonth}
                  month={currentMonth}
                  money={money}
                />
              ) : null}
              {taxCard}
            </div>
          ) : null}
        </div>
      ) : null}

      {branches && show("sucursales") ? <BranchesWidget rows={branches} currentId={ctx.businessId} money={(n, c) => formatMoney(n, c)} /> : null}

      {easy ? (
        <p className="text-center text-sm text-muted-foreground">
          Estás en Modo Fácil.{" "}
          <Link href="/dashboard/configuracion" className="text-primary hover:underline">
            Ver más detalles
          </Link>
        </p>
      ) : (
        <>
          {showTips && show("consejos") ? (
            <div>
              <div data-reveal>
                <InsightsCard insights={tips} limit={4} />
              </div>
            </div>
          ) : null}

          {activity.length ? <RecentActivity rows={activity} now={now} /> : null}

          {show("graficos") ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card data-reveal>
              <CardHeader>
                <CardTitle>Últimos 7 días</CardTitle>
                <CardDescription>Lo que vendiste y gastaste cada día.</CardDescription>
              </CardHeader>
              <CardContent>
                <SalesExpensesChart data={data.last7} currency={ctx.currency} caption="Ventas y gastos de cada uno de los últimos 7 días" />
              </CardContent>
            </Card>
            <Card data-reveal>
              <CardHeader>
                <CardTitle>Últimos 6 meses</CardTitle>
                <CardDescription>Cómo ha evolucionado tu negocio mes a mes.</CardDescription>
              </CardHeader>
              <CardContent>
                <SalesExpensesChart
                  data={data.months}
                  currency={ctx.currency}
                  caption="Ventas y gastos de cada uno de los últimos 6 meses"
                />
              </CardContent>
            </Card>
          </div>
          ) : null}

        </>
      )}
    </div>
  )
}

function LinkCard({
  href,
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  href: string
  icon: LucideIcon
  label: string
  value: string
  hint: string
  tone: string
}) {
  return (
    <Link href={href} data-reveal className="group flex flex-col rounded-2xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <span className="relative top-px inline-flex w-fit items-center gap-1.5 rounded-t-xl border border-b-0 bg-card px-3.5 pt-2 pb-1.5 text-xs font-medium text-muted-foreground transition-colors group-hover:bg-accent">
        <Icon className={`size-3.5 ${tone}`} />
        {label}
      </span>
      <span className="flex flex-1 items-center gap-3 rounded-2xl rounded-tl-none border bg-card px-4 py-3.5 shadow-xs transition-colors group-hover:bg-accent">
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="tabular block text-2xl font-semibold tracking-tight">{value}</span>
          <span className="block text-xs text-pretty text-muted-foreground first-letter:uppercase">
            <PrivateText>{hint}</PrivateText>
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  )
}
