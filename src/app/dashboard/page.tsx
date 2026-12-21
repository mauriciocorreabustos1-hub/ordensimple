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
  NotebookPen,
  PiggyBank,
  Radar,
  Receipt,
  ShoppingBag,
  TrendingDown,
  type LucideIcon,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InstallCard } from "@/components/app/install-app"
import { StatCard, ChangeBadge, DiffBadge, STAT_GROUP } from "@/components/app/stat-card"
import { MonthReceipt } from "@/components/dashboard/month-receipt"
import { HealthCard } from "@/components/dashboard/health-card"
import { QuickButtons } from "@/components/dashboard/quick-buttons"
import { TodayPanel } from "@/components/dashboard/today-panel"
import { SalesExpensesChart } from "@/components/dashboard/sales-expenses-chart"
import { WelcomeToast } from "@/components/dashboard/welcome-toast"
import { businessHealth, percentChange } from "@/lib/calculations"
import { formatMoney, referenceAmount } from "@/lib/currency"
import { MoneyStrip } from "@/components/dashboard/money-strip"
import { previousPeriod } from "@/lib/period"
import { getMoneySummary } from "@/server/queries/money"
import { parseRange } from "@/server/queries/records"
import { formatDate, formatTime, greeting, monthName, zonedParts } from "@/lib/dates"
import { daysUntil, formatDueDate, ppmAmount, vatDueDate, vatInfo } from "@/lib/vat"
import { getDashboardData } from "@/server/queries/dashboard"
import { getInsights } from "@/server/queries/insights"
import { getDebtors } from "@/server/queries/fiado"
import { getYearSummary } from "@/server/queries/results"
import { payablesDueBefore } from "@/server/queries/payables"
import { getRadar } from "@/server/queries/radar"
import { addDays, startOfDay, startOfMonth } from "@/lib/dates"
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
  const [data, insights, debts, year, payables, webOrders, mine, agendaToday, radar] = await Promise.all([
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
  ])
  // Los pagos a proveedores ya tienen su línea en el mismo recuadro; y lo que dice el radar no se repite en los consejos.
  const radarAlerts = (radar?.alerts ?? []).filter((a) => a.kind !== "pagos" || !payables.length)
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
  const payablesTotal = payables.reduce((sum, p) => sum + p.amount, 0)
  const overduePayables = payables.filter((p) => p.dueDate < startOfDay(now, ctx.timezone)).length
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
  const shortDay = (d: Date) => formatDate(d, ctx.timezone, { day: "numeric", month: "short" })
  const beforeLast = new Date(before.to.getTime() - 1)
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

  const ref = referenceAmount(ctx.currency)
  const monthMargin = data.month.sales > 0 ? data.month.profit / data.month.sales : null
  const currentMonth = monthName(now, ctx.timezone)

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
    <div className="space-y-6" data-enter>
      <Suspense>
        <WelcomeToast />
      </Suspense>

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

      <TodayPanel
        resultLabel={data.today.profit >= 0 ? "Hoy te quedó (aprox.)" : "Hoy perdiste (aprox.)"}
        result={money(Math.abs(data.today.profit))}
        sales={money(data.today.sales)}
        salesNote={data.today.salesCount === 1 ? "1 venta" : `${data.today.salesCount} ventas`}
        expenses={money(data.today.expenses)}
        empty={!data.today.sales && !data.today.expenses ? "Todavía no anotas ventas ni gastos. Cuando registres una venta, aquí verás cuánto te va quedando." : null}
      />

      {/* Cómo va el negocio y lo que hay que atender, juntos en un solo recuadro. */}
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        <HealthCard health={health} className="rounded-none border-x-0 border-t-0 bg-transparent last:border-b-0" />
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
            <span className="min-w-0 flex-1 font-medium text-pretty">{a.title}</span>
            <span className="shrink-0 text-primary max-sm:hidden">{a.action}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
        {payables.length ? (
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

      {strip ? (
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

      {/* Lo que te deben, la utilidad y el impuesto: como fichas de archivador, cada una con su pestaña. */}
      {(() => {
        const hasCuentas = Boolean(debts || thisMonth)
        const cuentas = hasCuentas ? (
          <section aria-labelledby="cuentas" className="space-y-3">
            <h2 id="cuentas" className="font-display text-lg font-semibold tracking-tight">
              Tus cuentas de {currentMonth}
            </h2>
            <div className={easy ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-1"}>
      {debts ? (
        <LinkCard
          href="/dashboard/clientes?segmento=deben"
          icon={NotebookPen}
          label="Te deben (fiado)"
          value={money(debts.total)}
          tone="text-warning"
          hint={
            debts.count === 0
              ? "Nadie te debe"
              : debts.count === 1
                ? "1 cliente con deuda · ver quién"
                : `${debts.count} clientes con deuda · ver quiénes`
          }
        />
      ) : null}
      {thisMonth ? (
        <LinkCard
          href="/dashboard/resultados"
          icon={thisMonth.s.profit >= 0 ? PiggyBank : TrendingDown}
          label={thisMonth.s.profit >= 0 ? "Utilidad del mes" : "Pérdida del mes"}
          value={money(Math.abs(thisMonth.s.profit))}
          tone={thisMonth.s.profit >= 0 ? "text-success" : "text-danger"}
          hint={`Descontando lo que te costó lo vendido${chargesVat ? ` y sin ${vat!.label}` : ""} · ver estado de resultados`}
        />
      ) : null}
      {chargesVat && thisMonth ? (
        <LinkCard
          href="/dashboard/resultados"
          icon={Landmark}
          label={ppm > 0 || withholding > 0 ? "F29 a pagar (aprox.)" : `${vat!.label} a pagar (aprox.)`}
          value={money(f29)}
          tone="text-primary"
          hint={
            f29 > 0
              ? `${ppm > 0 || withholding > 0 ? `${vat!.label} ${money(thisMonth.vatToPay)}${ppm > 0 ? ` + PPM ${money(ppm)}` : ""}${withholding > 0 ? ` + retención ${money(withholding)}` : ""} · ` : ""}Vence el ${formatDueDate(vatDue, ctx.timezone)} · faltan ${vatDaysLeft} días`
              : thisMonth.carryOut > 0
                ? `Por ahora no te toca pagar: tienes ${money(thisMonth.carryOut)} a favor`
                : "Este mes, por ahora, no te toca pagar"
          }
        />
      ) : null}
            </div>
          </section>
        ) : null
        if (easy) return cuentas
        return (
          <div className={`grid items-start gap-x-8 gap-y-8 ${hasCuentas ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]" : ""}`}>
            <MonthReceipt
              title={`La cuenta de ${currentMonth}`}
              subtitle={`${ctx.business.name} · del 1 al ${today.day}`}
              positive={data.month.profit >= 0}
              empty={!data.month.sales && !data.month.expenses ? "Este mes todavía no hay ventas ni gastos anotados. Cuando registres el primero, aquí verás la cuenta." : null}
              lines={[
                {
                  label: "Vendiste",
                  value: money(data.month.sales),
                  note: <ChangeBadge change={percentChange(data.month.sales, data.prevMonth.sales)} label="vs. mismas fechas del mes pasado" />,
                },
                {
                  label: "Gastaste",
                  value: money(data.month.expenses),
                  minus: true,
                  note: (
                    <ChangeBadge change={percentChange(data.month.expenses, data.prevMonth.expenses)} label="vs. mismas fechas del mes pasado" invert />
                  ),
                },
              ]}
              result={{
                label: data.month.profit >= 0 ? "Te quedó" : "Perdiste",
                value: money(Math.abs(data.month.profit)),
                note: <DiffBadge current={data.month.profit} previous={data.prevMonth.profit} money={money} label="vs. mismas fechas del mes pasado" />,
              }}
              footnote={
                (monthMargin !== null && monthMargin > 0) || thisMonth ? (
                  <>
                    {monthMargin !== null && monthMargin > 0
                      ? `Por cada ${money(ref)} que vendes, unos ${money(Math.round(ref * monthMargin))} te quedan después de tus gastos. `
                      : null}
                    {thisMonth
                      ? `“${data.month.profit >= 0 ? "Te quedó" : "Perdiste"}” es lo vendido menos lo gastado; la ${thisMonth.s.profit >= 0 ? "utilidad" : "pérdida"} del mes además descuenta lo que te costó la mercadería${chargesVat ? ` y el ${vat!.label}` : ""}, por eso son cifras distintas.`
                      : null}
                  </>
                ) : null
              }
            />
            {cuentas}
          </div>
        )
      })()}

      {easy ? (
        <p className="text-center text-sm text-muted-foreground">
          Estás en Modo Fácil.{" "}
          <Link href="/dashboard/configuracion" className="text-primary hover:underline">
            Ver más detalles
          </Link>
        </p>
      ) : (
        <>
          {showTips ? (
            <div>
              <div data-reveal>
                <InsightsCard insights={tips} limit={4} />
              </div>
            </div>
          ) : null}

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

          <section aria-labelledby="comparar" className="space-y-3">
            <h2 id="comparar" className="font-display text-lg font-semibold tracking-tight">
              Comparaciones
            </h2>
            <div className={`grid gap-3 sm:grid-cols-2 ${STAT_GROUP}`}>
              <ComparisonCard
                title="Esta semana vs. semana pasada"
                note="Desde el lunes hasta hoy, comparado con los mismos días de la semana pasada."
                current={data.week.sales}
                previous={data.prevWeek.sales}
                currentProfit={data.week.profit}
                previousProfit={data.prevWeek.profit}
                money={money}
              />
              <ComparisonCard
                title="Este mes vs. mes anterior"
                note="Desde el día 1 hasta hoy, comparado con las mismas fechas del mes pasado."
                current={data.month.sales}
                previous={data.prevMonth.sales}
                currentProfit={data.month.profit}
                previousProfit={data.prevMonth.profit}
                money={money}
              />
            </div>
          </section>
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
          <span className="block text-xs text-pretty text-muted-foreground">{hint}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  )
}

function ComparisonCard({
  title,
  note,
  current,
  previous,
  currentProfit,
  previousProfit,
  money,
}: {
  title: string
  note: string
  current: number
  previous: number
  currentProfit: number
  previousProfit: number
  money: (n: number) => string
}) {
  return (
    <div data-reveal className="space-y-3 rounded-2xl border bg-card p-4 md:p-5">
      <p className="font-medium">{title}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-3 *:min-w-fit *:flex-1">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Ventas</p>
          <p className="tabular text-lg font-semibold">{money(current)}</p>
          <p className="tabular text-xs text-muted-foreground">antes: {money(previous)}</p>
          <ChangeBadge change={percentChange(current, previous)} />
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Ganancia aprox.</p>
          <p className={`tabular text-lg font-semibold ${currentProfit < 0 ? "text-danger" : ""}`}>{money(currentProfit)}</p>
          <p className="tabular text-xs text-muted-foreground">antes: {money(previousProfit)}</p>
          <DiffBadge current={currentProfit} previous={previousProfit} money={money} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  )
}
