import type { Metadata } from "next"
import Link from "next/link"
import { businessLogoUrl } from "@/components/app/business-logo"
import { PageHeader } from "@/components/app/page-header"
import { StoreEditor } from "@/components/store/store-editor"
import { StoreResults } from "@/components/store/store-results"
import { getAppUrl } from "@/lib/app-url"
import { db } from "@/lib/db"
import { canUseFeature } from "@/lib/plans"
import { can } from "@/lib/roles"
import { readStoreConfig } from "@/lib/store-config"
import { cn } from "@/lib/utils"
import { photosConfigured } from "@/server/product-photos"
import { getStoreStats } from "@/server/queries/store-stats"
import { requireBusiness } from "@/server/session"
import { FOR_SALE } from "@/server/store-page"

export const metadata: Metadata = { title: "Tienda online" }

export default async function StoreEditorPage({ searchParams }: PageProps<"/dashboard/tienda">) {
  const ctx = await requireBusiness()
  const results = (await searchParams).vista === "resultados"
  const b = ctx.business
  const pro = canUseFeature(b.plan, "store")
  const tabs = [
    { href: "/dashboard/tienda", label: "Diseño y ajustes", on: !results },
    { href: "/dashboard/tienda?vista=resultados", label: "Resultados", on: results },
  ]
  const header = (
    <>
      <PageHeader title="Tienda online" description="Tu página para vender y recibir reservas, con tu marca." />
      <nav className="flex gap-2" aria-label="Tienda online">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", t.on ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70")}>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  )
  if (!can(ctx.role, "settings:manage")) {
    return (
      <div className="space-y-6">
        <PageHeader title="Tienda online" description="Tu página para vender y recibir reservas, con tu marca." />
        <p className="text-muted-foreground">Solo la persona a cargo del negocio puede ver y cambiar la tienda.</p>
      </div>
    )
  }
  if (results) {
    return (
      <div className="space-y-6">
        {header}
        <StoreResults stats={await getStoreStats(ctx.businessId, ctx.timezone)} currency={ctx.currency} />
      </div>
    )
  }
  const [products, services, members] = await Promise.all([
    db.product.findMany({ where: { businessId: ctx.businessId, ...FOR_SALE }, select: { id: true, name: true, sku: true, cost: true, price: true, stock: true, saleUnit: true }, orderBy: { name: "asc" }, take: 2000 }),
    db.product.count({ where: { businessId: ctx.businessId, isService: true, active: true } }),
    db.businessMember.findMany({ where: { businessId: ctx.businessId }, select: { userId: true, user: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
  ])
  return (
    <div className="space-y-6">
      {header}
      <StoreEditor
        businessName={b.name}
        currency={ctx.currency}
        appUrl={getAppUrl()}
        enabled={b.storeEnabled}
        slug={b.storeSlug}
        whatsapp={b.storeWhatsapp}
        title={b.storeTitle}
        message={b.storeMessage}
        config={readStoreConfig(b.storeConfig)}
        logoUrl={businessLogoUrl(b.id, b.logoUpdatedAt)}
        products={can(ctx.role, "finances:view") ? products : products.map((p) => ({ ...p, cost: 0 }))}
        staff={members.map((m) => ({ id: m.userId, name: m.user.name }))}
        hasServices={services > 0}
        photos={photosConfigured()}
        locked={pro ? null : "Prueba cómo queda tu tienda gratis. Para guardarla y publicarla necesitas el plan Pro."}
        disabled={false}
      />
    </div>
  )
}
