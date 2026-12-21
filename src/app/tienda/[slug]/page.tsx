import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { businessLogoUrl } from "@/components/app/business-logo"
import { StoreTheme } from "@/components/store/store-theme"
import { StoreView } from "@/components/store/store-view"
import { getAppUrl } from "@/lib/app-url"
import { formatMoney } from "@/lib/currency"
import { db } from "@/lib/db"
import { STORE_SLUG_RE } from "@/lib/store"
import type { StoreConfig } from "@/lib/store-config"
import { allowsDecimals } from "@/lib/units"
import { bookableServices, getBookableBusiness } from "@/server/booking"
import { FOR_SALE, getStore, getStoreData, type StoreData } from "@/server/store-page"
import { storeTables } from "@/server/store-tables"

/** El producto de un enlace directo (?p=…), si está a la venta en esa tienda. */
async function sharedProduct(storeId: string, id: unknown) {
  if (typeof id !== "string" || !/^[\w-]{8,40}$/.test(id)) return null
  return db.product.findFirst({ where: { id, businessId: storeId, ...FOR_SALE }, select: { id: true, name: true, price: true, description: true, imageUrl: true } })
}

export async function generateMetadata({ params, searchParams }: PageProps<"/tienda/[slug]">): Promise<Metadata> {
  const { slug } = await params
  const store = await getStore(slug)
  if (!store) return { title: "Tienda no encontrada", robots: { index: false } }
  const base = `/tienda/${slug}`
  const hidden = store.config.indexable ? {} : { robots: { index: false, follow: false } }
  const icon = businessLogoUrl(store.id, store.logoUpdatedAt)
  const icons = icon ? { icons: { icon, apple: icon } } : {}
  // Enlace directo a un producto: al compartirlo en WhatsApp o redes se ve con su foto, nombre y precio.
  const product = await sharedProduct(store.id, (await searchParams).p)
  if (product) {
    const price = formatMoney(product.price, store.currency)
    const text = product.description ? `${price} · ${product.description.replace(/\s+/g, " ").slice(0, 150)}` : `${price} en ${store.name}. Haz tu pedido en línea.`
    const url = `${base}?p=${product.id}`
    return {
      title: { absolute: `${product.name} · ${store.name}` },
      description: text,
      alternates: { canonical: url },
      ...hidden,
      ...icons,
      openGraph: { title: `${product.name} · ${price}`, description: text, siteName: store.name, url, ...(product.imageUrl ? { images: [{ url: product.imageUrl, alt: product.name }] } : {}) },
      twitter: { card: product.imageUrl ? "summary_large_image" : "summary", title: `${product.name} · ${price}`, description: text, ...(product.imageUrl ? { images: [product.imageUrl] } : {}) },
    }
  }
  const bookable = await getBookableBusiness(slug)
  const [services, forSale, withPhoto] = await Promise.all([
    bookable ? bookableServices(bookable.id) : [],
    db.product.count({ where: { businessId: store.id, ...FOR_SALE } }),
    store.config.banner ? null : db.product.findFirst({ where: { businessId: store.id, ...FOR_SALE, imageUrl: { not: null } }, select: { imageUrl: true }, orderBy: { updatedAt: "desc" } }),
  ])
  const what = services.length && forSale ? "Tienda y reservas en línea" : services.length ? "Reserva tu hora" : "Tienda online"
  const description =
    store.storeMessage ||
    store.config.about.replace(/\s+/g, " ").slice(0, 155) ||
    (services.length ? `Reserva tu hora en ${store.name} en un minuto.` : `Mira los productos y precios de ${store.name} y haz tu pedido en línea.`)
  const image = store.config.banner ?? withPhoto?.imageUrl
  return {
    title: { absolute: `${store.name} · ${what}` },
    description,
    alternates: { canonical: base },
    // Una tienda casi vacía (menos de 3 productos y sin reservas) no se muestra en Google: le restaría calidad al sitio.
    ...(!services.length && forSale < 3 ? { robots: { index: false, follow: true } } : hidden),
    ...icons,
    openGraph: { title: store.name, description, siteName: store.name, url: base, ...(image ? { images: [{ url: image, alt: store.name }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title: store.name, description, ...(image ? { images: [image] } : {}) },
  }
}

/** Datos estructurados para buscadores: el negocio y, en un enlace directo, el producto. Solo lo que el negocio escribió. */
function structuredData(data: StoreData, config: StoreConfig, productId: string | null) {
  const url = `${getAppUrl()}/tienda/${data.slug}`
  const logo = businessLogoUrl(data.business.id, data.business.logoUpdatedAt)
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
  const store = {
    "@type": data.products.length ? "Store" : "LocalBusiness",
    "@id": `${url}#negocio`,
    name: data.business.name,
    url,
    ...(config.about || data.business.message ? { description: config.about || data.business.message } : {}),
    ...(logo ? { logo: `${getAppUrl()}${logo}` } : {}),
    ...(config.banner ? { image: new URL(config.banner, getAppUrl()).href } : {}),
    ...(config.phone || data.business.whatsapp ? { telephone: config.phone || data.business.whatsapp } : {}),
    ...(config.address ? { address: { "@type": "PostalAddress", streetAddress: config.address, addressCountry: "CL" } } : {}),
    ...(config.instagram ? { sameAs: [`https://www.instagram.com/${config.instagram}`] } : {}),
    ...(config.hours?.some(Boolean)
      ? { openingHoursSpecification: config.hours.flatMap((h, i) => (h ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${days[i]}`, opens: h.open, closes: h.close }] : [])) }
      : {}),
  }
  const p = productId ? data.products.find((x) => x.id === productId) : null
  const product = p && {
    "@type": "Product",
    name: p.name,
    ...(p.description ? { description: p.description } : {}),
    ...(p.photos.length ? { image: p.photos } : {}),
    ...(p.category ? { category: p.category } : {}),
    offers: {
      "@type": "Offer",
      url: `${url}?p=${p.id}`,
      price: p.price,
      priceCurrency: data.business.currency,
      availability: "https://schema.org/InStock",
      seller: { "@id": `${url}#negocio` },
      ...(allowsDecimals(p.unit) ? { priceSpecification: { "@type": "UnitPriceSpecification", price: p.price, priceCurrency: data.business.currency, unitCode: { kg: "KGM", l: "LTR", m: "MTR" }[p.unit] } } : {}),
    },
  }
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [store, ...(product ? [product] : [])] }).replace(/</g, "\\u003c")
}

export default async function StorePage({ params, searchParams }: PageProps<"/tienda/[slug]">) {
  const { slug } = await params
  const { mesa, p, ver } = await searchParams
  const store = await getStore(slug)
  if (!store) {
    // Si el negocio cambió la dirección de su tienda, los enlaces viejos llevan a la nueva.
    const moved = STORE_SLUG_RE.test(slug) ? await db.business.findFirst({ where: { storeOldSlugs: { has: slug }, storeSlug: { not: null } }, select: { storeSlug: true } }) : null
    if (moved?.storeSlug) permanentRedirect(`/tienda/${moved.storeSlug}`)
    notFound()
  }
  // Abierta desde el QR de una mesa: solo si es una mesa del local.
  const [data, tables] = await Promise.all([getStoreData(store), typeof mesa === "string" ? storeTables(store.id) : Promise.resolve<string[]>([])])
  const table = typeof mesa === "string" && tables.includes(mesa) ? mesa : null
  const productId = typeof p === "string" ? p : null
  return (
    <>
      <StoreTheme config={store.config} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(data, store.config, productId) }} />
      <StoreView data={data} config={store.config} table={table} openProductId={productId} startTab={ver === "reservas" || ver === "productos" ? ver : null} />
    </>
  )
}
