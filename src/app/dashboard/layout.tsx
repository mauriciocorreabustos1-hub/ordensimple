import type { Metadata } from "next"
import { AlertsLink, AppSidebar } from "@/components/app/app-sidebar"
import { GlobalSearch, SearchButton } from "@/components/app/global-search"
import { ScaleProvider, ScanGuard } from "@/components/app/scan-listener"
import { readScaleConfig } from "@/lib/scale"
import { getCurrency } from "@/lib/currency"
import { Logo } from "@/components/app/logo"
import { MobileNav } from "@/components/app/mobile-nav"
import { productCodes } from "@/lib/barcodes"
import { QuickActionsProvider } from "@/components/app/quick-actions"
import { activePromotions } from "@/server/sale-core"
import { EmailConfirmedToast, EmailVerifyBanner } from "@/components/app/email-verify-banner"
import { UserMenu } from "@/components/app/user-menu"
import { WelcomeTour } from "@/components/app/welcome-tour"
import { GuidedTour } from "@/components/app/guided-tour"
import { DiscountApprovals } from "@/components/app/discount-approvals"
import { OfflineSalesBar, OfflineSalesProvider } from "@/components/app/offline-sales"
import { db } from "@/lib/db"
import { businessProfile } from "@/lib/business-kind"
import { canUseFeature } from "@/lib/plans"
import { canApproveDiscounts } from "@/lib/roles"
import { vatInfo } from "@/lib/vat"
import { isAdmin as checkAdmin } from "@/server/admin"
import { requireBusiness } from "@/server/session"
import { can } from "@/lib/roles"
import { planBannerFor } from "@/server/plan-reminders"
import { unreadNotices } from "@/server/support"
import { MenuPrefsProvider } from "@/components/app/menu-prefs"
import { unseenAlerts } from "@/server/queries/my-alerts"
import { Notices } from "@/components/app/notices"
import { PlanEndingBanner } from "@/components/app/plan-ending-banner"

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const ctx = await requireBusiness()
  const kind = { ...businessProfile(ctx.business.type), chile: ctx.business.country === "CL" }

  const [products, categories, customers, memberships, suppliers, teamSize, promotions, notices, unseen, isAdmin, planBanner, services] = await Promise.all([
    db.product.findMany({
      where: { businessId: ctx.businessId, active: true },
      select: { id: true, name: true, price: true, wholesalePrice: true, wholesaleMin: true, stock: true, trackStock: true, saleUnit: true, categoryId: true, sku: true, barcodes: { select: { code: true } } },
      orderBy: { name: "asc" },
      take: 500,
    }),
    db.expenseCategory.findMany({
      where: { businessId: ctx.businessId },
      select: { id: true, name: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    db.customer.findMany({
      where: { businessId: ctx.businessId },
      select: { name: true, wholesale: true },
      orderBy: { name: "asc" },
      take: 500,
    }),
    db.businessMember.findMany({
      where: { userId: ctx.user.id, business: { onboardingCompleted: true } },
      select: { business: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    // Para elegir el proveedor al anotar un gasto: los que más compras primero.
    db.supplier.findMany({
      where: { businessId: ctx.businessId },
      select: { name: true },
      orderBy: [{ expenses: { _count: "desc" } }, { name: "asc" }],
      take: 200,
    }),
    // Con equipo, el dueño y los administradores reciben las solicitudes de descuento.
    canApproveDiscounts(ctx.role) ? db.businessMember.count({ where: { businessId: ctx.businessId } }) : Promise.resolve(0),
    // Promociones vigentes: se muestran al vender (el servidor las vuelve a calcular al guardar).
    activePromotions(ctx.businessId, ctx.business.plan),
    unreadNotices(ctx.user.id, ctx.businessId),
    unseenAlerts(ctx.user.id, ctx.businessId),
    checkAdmin(ctx.user.email),
    // El plan está por vencer o venció hace poco: lo ve quien puede contratar.
    can(ctx.role, "settings:manage") ? planBannerFor(ctx.businessId, ctx.timezone) : Promise.resolve(null),
    // Servicios y Agenda: por el rubro, o porque el negocio ya tiene servicios creados.
    kind.services ? Promise.resolve(true) : db.product.findFirst({ where: { businessId: ctx.businessId, isService: true }, select: { id: true } }).then(Boolean),
  ])
  const profile = { ...kind, services }
  const businesses = memberships.map((m) => ({ ...m.business, active: m.business.id === ctx.businessId }))

  return (
    <OfflineSalesProvider businessId={ctx.businessId}>
      <ScaleProvider config={readScaleConfig(ctx.settings.scaleBarcode)} decimals={getCurrency(ctx.currency).decimals} scanner={ctx.settings.scannerEnabled}>
      <QuickActionsProvider
        currency={ctx.currency}
        timezone={ctx.timezone}
        defaultPayment={ctx.settings.defaultPayment}
        // La comisión de la máquina es dato del negocio: solo la ven el dueño y los administradores.
        cardFees={canApproveDiscounts(ctx.role) ? { debit: ctx.settings.cardFeeDebit, credit: ctx.settings.cardFeeCredit } : undefined}
        continuousScan={canUseFeature(ctx.business.plan, "fastScan")}
        fiado={canUseFeature(ctx.business.plan, "customers")}
        cashClose={canUseFeature(ctx.business.plan, "cashClose")}
        canApproveDiscounts={canApproveDiscounts(ctx.role)}
        productsOnly={!canApproveDiscounts(ctx.role) && ctx.settings.employeesProductsOnly}
        promotions={promotions}
        products={products.map(({ sku, barcodes, ...p }) => ({ ...p, codes: productCodes({ sku, barcodes }) }))}
        categories={categories}
        chargesVat={ctx.settings.chargesVat}
        vat={ctx.settings.chargesVat ? vatInfo(ctx.business.country) : null}
        loyalty={canUseFeature(ctx.business.plan, "loyalty") && ctx.settings.loyaltyEnabled}
        chile={ctx.business.country === "CL"}
        customers={customers.map((c) => c.name)}
        wholesaleCustomers={customers.filter((c) => c.wholesale).map((c) => c.name)}
        suppliers={suppliers.map((s) => s.name)}
      >
        {/* Cambiar de negocio trae otro menú: por eso la clave. */}
        <MenuPrefsProvider key={ctx.member.id} initial={{ favorites: ctx.member.favorites, closedGroups: ctx.member.closedGroups }}>
        {/* data-app-chrome: menú y barras, que se esconden en los primeros pasos (ver globals.css, [data-foco]). */}
        <div data-app-chrome>
        <AppSidebar
          businessId={ctx.businessId}
          logoUpdatedAt={ctx.business.logoUpdatedAt}
          businessName={ctx.business.name}
          role={ctx.role}
          userName={ctx.user.name}
          userEmail={ctx.user.email}
          userImage={ctx.user.image}
          businesses={businesses}
          isAdmin={isAdmin}
          profile={profile}
          showPro={ctx.business.plan === "FREE"}
          unseenAlerts={unseen}
        />
        </div>
        <div data-app-content className="min-h-dvh bg-background lg:pl-64">
          <header data-app-chrome className="sticky top-safe z-30 flex h-14 items-center justify-between border-b bg-background/90 px-4 backdrop-blur lg:hidden">
            <Logo href="/" />
            <div className="flex items-center gap-1">
              <SearchButton compact />
              <AlertsLink unseen={unseen} />
              <UserMenu name={ctx.user.name} email={ctx.user.email} image={ctx.user.image} businesses={businesses} isAdmin={isAdmin} />
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
            {ctx.user.emailVerified ? null : <EmailVerifyBanner email={ctx.user.email} />}
            <EmailConfirmedToast />
            <OfflineSalesBar businessId={ctx.businessId} currency={ctx.currency} />
            {planBanner ? <PlanEndingBanner {...planBanner} /> : null}
            <Notices notices={notices} />
            {/* data-page: cada pantalla entra suave al abrirla (ver globals.css). */}
            <div data-page>{children}</div>
          </main>
        </div>
        <div data-app-chrome>
          <MobileNav userName={ctx.user.name} userEmail={ctx.user.email} role={ctx.role} profile={profile} showPro={ctx.business.plan === "FREE"} />
        </div>
        <GlobalSearch role={ctx.role} profile={profile} />
        </MenuPrefsProvider>
        <ScanGuard enabled={ctx.settings.scannerEnabled} />
        {/* Tutorial de bienvenida: se abre solo la primera vez que la persona entra a la app. */}
        <WelcomeTour show={!(ctx.user as { welcomeTourAt?: Date | null }).welcomeTourAt} />
        {/* Guía práctica (anotar una venta, un gasto…): empieza desde la bienvenida. */}
        <GuidedTour />
        {teamSize > 1 ? <DiscountApprovals currency={ctx.currency} /> : null}
      </QuickActionsProvider>
      </ScaleProvider>
    </OfflineSalesProvider>
  )
}
