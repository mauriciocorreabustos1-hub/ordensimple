import "server-only"
import { cache } from "react"
import { db } from "@/lib/db"
import { availableStock, COMBO_STOCK } from "@/lib/combos"
import { addDays, toDateKey } from "@/lib/dates"
import { canUseFeature, effectivePlan } from "@/lib/plans"
import { STORE_SLUG_RE } from "@/lib/store"
import { readStoreConfig, type StoreConfig } from "@/lib/store-config"
import { allowsDecimals } from "@/lib/units"
import { bookableDays, bookableServices, bookableStaff, getBookableBusiness } from "@/server/booking"
import { storePayRule } from "@/server/mp-marketplace"
import { activePromotions } from "@/server/sale-core"
import { readAddons } from "@/lib/addons"

const SELECT = {
  id: true,
  name: true,
  currency: true,
  timezone: true,
  plan: true,
  planExpiresAt: true,
  storeEnabled: true,
  storeSlug: true,
  storeWhatsapp: true,
  storeTitle: true,
  storeMessage: true,
  storeConfig: true,
  logoUpdatedAt: true,
} as const

/** Tienda publicada y con plan vigente; si no, la página no existe. */
export const getStore = cache(async (slug: string) => {
  if (!STORE_SLUG_RE.test(slug)) return null
  const b = await db.business.findUnique({ where: { storeSlug: slug }, select: SELECT })
  if (!b || !b.storeEnabled || !b.storeWhatsapp || !canUseFeature(effectivePlan(b), "store")) return null
  return { ...b, config: readStoreConfig(b.storeConfig) }
})

/** Lo que está a la venta en línea: activo, con precio, con stock y que no sea un servicio (esos se reservan). */
export const FOR_SALE = { active: true, isService: false, price: { gt: 0 } } as const

/** Los productos más vendidos de los últimos 90 días (en ventas distintas, no en unidades: así 1 kg no pesa igual que 1 pan). */
async function bestsellers(businessId: string, timezone: string) {
  const rows = await db.saleItem.groupBy({
    by: ["productId"],
    where: { productId: { not: null }, sale: { businessId, createdAt: { gte: addDays(new Date(), -90, timezone) } }, product: FOR_SALE },
    _count: { _all: true },
    orderBy: { _count: { productId: "desc" } },
    take: 12,
  })
  return rows.filter((r) => r._count._all >= 2).map((r) => r.productId!)
}

/** Todo lo que muestra la tienda de un negocio, con sus datos de verdad. La usan la página pública y la vista previa del editor. */
export async function getStoreData(b: { id: string; name: string; currency: string; timezone: string; plan: Parameters<typeof effectivePlan>[0]["plan"]; planExpiresAt: Date | null; storeSlug: string | null; storeWhatsapp: string | null; storeTitle: string | null; storeMessage: string | null; logoUpdatedAt: Date | null; config: StoreConfig }) {
  const plan = effectivePlan(b)
  const booking = b.storeSlug ? await getBookableBusiness(b.storeSlug) : null
  const [products, promotions, coupons, payRule, best, services, staff] = await Promise.all([
    db.product.findMany({
      where: { businessId: b.id, ...FOR_SALE, OR: [{ trackStock: false }, { stock: { gt: 0 } }, { comboItems: { some: {} } }] },
      select: { id: true, name: true, description: true, uses: true, benefits: true, price: true, saleUnit: true, stock: true, trackStock: true, comboItems: COMBO_STOCK, imageUrl: true, gallery: true, categoryId: true, category: { select: { name: true } }, variantGroup: true, variantName: true, addons: true },
      orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
      take: 500,
    }),
    activePromotions(b.id, plan),
    canUseFeature(plan, "promos") ? db.storeCoupon.count({ where: { businessId: b.id, active: true } }).then((n) => n > 0) : false,
    storePayRule(b.id),
    bestsellers(b.id, b.timezone),
    booking ? bookableServices(booking.id) : [],
    booking ? bookableStaff(booking.id, booking.config.bookingStaff) : [],
  ])
  return {
    /** Hora del servidor: la página parte con ella para que lo dibujado aquí y en el navegador coincida. */
    now: new Date().toISOString(),
    slug: b.storeSlug ?? "",
    business: { id: b.id, name: b.name, currency: b.currency, timezone: b.timezone, whatsapp: b.storeWhatsapp, title: b.storeTitle, message: b.storeMessage, logoUpdatedAt: b.logoUpdatedAt?.toISOString() ?? null },
    products: products.flatMap((p) => {
      const stock = availableStock(p)
      if (stock !== null && stock <= 0) return []
      return [
        {
          id: p.id,
          name: p.name,
          price: p.price,
          unit: p.saleUnit,
          category: p.category?.name ?? null,
          categoryId: p.categoryId,
          max: allowsDecimals(p.saleUnit) ? Math.min(999, stock ?? 999) : Math.min(99, Math.floor(stock ?? 99)),
          photos: [p.imageUrl, ...p.gallery].filter((u): u is string => Boolean(u)),
          description: p.description,
          uses: p.uses,
          benefits: p.benefits,
          group: p.variantGroup && p.variantName ? p.variantGroup : null,
          variant: p.variantName,
          addons: readAddons(p.addons),
        },
      ]
    }).filter((p) => p.max > 0),
    best,
    promotions: promotions.filter((p) => p.online),
    coupons,
    payRule,
    booking:
      booking && services.length
        ? {
            services: services.map((s) => ({ id: s.id, name: s.name, price: s.price, durationMin: s.durationMin!, description: s.description })),
            staff: staff.map((p) => ({ id: p.id, name: p.name.split(" ")[0] })),
            days: bookableDays(booking),
            today: toDateKey(new Date(), booking.timezone),
          }
        : null,
  }
}
export type StoreData = Awaited<ReturnType<typeof getStoreData>>
export type StoreProduct = StoreData["products"][number]
