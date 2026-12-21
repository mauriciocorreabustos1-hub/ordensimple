import { readStoreConfig } from "@/lib/store-config"
import type { MetadataRoute } from "next"
import { getAppUrl } from "@/lib/app-url"
import { db } from "@/lib/db"
import { linkPublicUrl } from "@/server/links"
import { canUseFeature, effectivePlan } from "@/lib/plans"
import { RUBROS } from "@/lib/rubros"

// Páginas públicas para buscadores (Google, Bing).
const PAGES = [
  "",
  "/funciones",
  "/restaurantes",
  "/como-funciona",
  "/demo",
  "/precios",
  "/instalar",
  "/descargar",
  "/preguntas-frecuentes",
  "/calculadoras",
  "/calculadoras/precio-de-venta",
  "/calculadoras/punto-de-equilibrio",
  "/calculadoras/meta-de-ganancia",
  "/calculadoras/iva",
  "/calculadoras/comision-tarjetas",
  "/guias",
  "/guias/como-llevar-el-fiado",
  "/guias/como-hacer-el-cierre-de-caja",
  "/guias/como-calcular-la-ganancia-de-tu-negocio",
  "/terminos",
  "/privacidad",
  "/desarrolladores",
  "/guias/como-controlar-el-inventario",
  "/guias/como-separar-el-dinero-del-negocio",
  "/rubros",
  "/ordencrm",
  "/ordensimple-vs-excel",
  "/software-de-gestion-para-pymes",
  "/guias/como-ordenar-mi-negocio",
  ...RUBROS.map((r) => `/rubros/${r.slug}`),
]

// Se rehace cada día: así suma las páginas de OrdenSimple Links que se van publicando.
export const revalidate = 86400

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getAppUrl()
  const pages: MetadataRoute.Sitemap = PAGES.map((path) => ({
    url: `${base}${path}`,
    changeFrequency: "weekly",
    priority: path === "" ? 1 : 0.8,
  }))
  // Las páginas de enlaces publicadas (si la base no responde, el mapa sale igual con las páginas del sitio).
  const links = await db.linkPage
    .findMany({ where: { published: true }, select: { slug: true, publishedAt: true }, orderBy: { publishedAt: "desc" }, take: 5000 })
    .catch(() => [])
  // Las tiendas online publicadas con al menos un producto a la venta (las mismas reglas que la página de la tienda).
  const stores = await db.business
    .findMany({
      where: { storeEnabled: true, storeSlug: { not: null }, storeWhatsapp: { not: null }, products: { some: { active: true, isService: false, price: { gt: 0 } } } },
      select: { storeSlug: true, storeConfig: true, plan: true, planExpiresAt: true, updatedAt: true, _count: { select: { products: { where: { active: true, isService: false, price: { gt: 0 } } } } } },
      take: 5000,
    })
    .catch(() => [])
  return [
    ...pages,
    ...links.map((l) => ({ url: linkPublicUrl(l.slug), lastModified: l.publishedAt ?? undefined, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...stores
      // Igual que la página: solo las que tienen al menos 3 productos a la venta.
      .filter((s) => readStoreConfig(s.storeConfig).indexable && canUseFeature(effectivePlan(s), "store") && s._count.products >= 3)
      .map((s) => ({ url: `${base}/tienda/${s.storeSlug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.5 })),
  ]
}
