"use client"

import * as React from "react"
import Link from "next/link"
import { AtSign, Clock, MapPin, PackageSearch, Phone, Search, Truck, X } from "lucide-react"
import { toast } from "sonner"
import { BusinessLogo } from "@/components/app/business-logo"
import { WhatsAppIcon } from "@/components/landing/social-links"
import { BookingFlow } from "@/components/store/booking-flow"
import { ProductSheet } from "@/components/store/product-sheet"
import { CartLines, Catalog, groupProducts, inCart, matches, pricing, type CartLine, type StoreItem } from "@/components/store/store-catalog"
import { cartKey, pickAddons, readCartKey, withAddons } from "@/lib/addons"
import { Checkout, type Done } from "@/components/store/store-checkout"
import { formatMoney } from "@/lib/currency"
import { applyPromotions } from "@/lib/promotions"
import { itemCount, orderTrackPath } from "@/lib/store"
import { hoursLines, storeOpen, type StoreConfig } from "@/lib/store-config"
import { lineTotal, validQuantity } from "@/lib/units"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"
import { existingStoreOrders } from "@/server/actions/store"
import type { StoreData, StoreProduct } from "@/server/store-page"

const CART_KEY = (slug: string) => `ordensimple-carro-${slug}`
/** Pedidos hechos desde este teléfono, para volver a ver en qué van. */
const ORDERS_KEY = (slug: string) => `ordensimple-pedidos-${slug}`
const ORDERS_DAYS = 14
type RecentOrder = { code: string; track: string; at: number }

function readRecent(slug: string): RecentOrder[] {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_KEY(slug)) ?? "[]") as RecentOrder[]
    return Array.isArray(list) ? list.filter((o) => o && typeof o.track === "string" && Date.now() - o.at < ORDERS_DAYS * 86_400_000).slice(0, 3) : []
  } catch {
    return []
  }
}

function writeRecent(slug: string, list: RecentOrder[]) {
  try {
    localStorage.setItem(ORDERS_KEY(slug), JSON.stringify(list.slice(0, 3)))
  } catch {}
}

/** Cuenta un paso de la visita, sin cookies y sin frenar la página. */
function track(slug: string, body: Record<string, unknown>) {
  const data = JSON.stringify({ slug, ...body })
  try {
    if (navigator.sendBeacon?.("/api/tienda/evento", new Blob([data], { type: "text/plain" }))) return
  } catch {}
  fetch("/api/tienda/evento", { method: "POST", body: data, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {})
}

const anchor = (i: number) => `cat-${i}`

/** La tienda completa de un negocio. La página pública y la vista previa del editor muestran exactamente esto. */
export function StoreView({
  data,
  config,
  table = null,
  openProductId = null,
  startTab = null,
  preview = false,
}: {
  data: StoreData
  config: StoreConfig
  /** Mesa desde la que abrieron la carta con el QR (el pedido se sirve en la mesa). */
  table?: string | null
  /** Producto que viene en el enlace (?p=…): la tienda se abre con su ficha. */
  openProductId?: string | null
  startTab?: "productos" | "reservas" | null
  /** En el editor se ve igual, pero no se guardan pedidos ni visitas. */
  preview?: boolean
}) {
  const { slug, business, products, booking } = data
  const { currency, timezone } = business
  const money = React.useCallback((n: number) => formatMoney(n, currency), [currency])

  // Parte con la hora del servidor (para que coincida lo dibujado) y después sigue la del teléfono.
  const [now, setNow] = React.useState(() => new Date(data.now))
  React.useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const t = setInterval(tick, 60_000)
    return () => clearInterval(t)
  }, [])

  // ── Carro ──
  const [cart, setCart] = React.useState<Record<string, number>>({})
  const [loaded, setLoaded] = React.useState(false)
  React.useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY(slug)) ?? "{}") as Record<string, number>
      // Solo lo que sigue a la venta, con agregados que todavía existen, y hasta lo que queda.
      const byId = new Map(products.map((p) => [p.id, p]))
      const used = new Map<string, number>()
      const valid = Object.entries(saved ?? {}).flatMap(([key, value]) => {
        const { productId, ids } = readCartKey(key)
        const p = byId.get(productId)
        const choice = p && pickAddons(p.addons, ids)
        if (!p || !choice || "error" in choice || cartKey(p.id, choice.ids) !== key) return []
        const n = Math.min(Number(value) || 0, p.max - (used.get(p.id) ?? 0))
        if (n <= 0 || !validQuantity(n, p.unit)) return []
        used.set(p.id, (used.get(p.id) ?? 0) + n)
        return [[key, n] as const]
      })
      // eslint-disable-next-line react-hooks/set-state-in-effect -- el carro guardado solo existe en el navegador
      if (valid.length && !preview) setCart(Object.fromEntries(valid))
    } catch {}
    setLoaded(true)
  }, [slug, products, preview])
  React.useEffect(() => {
    if (!loaded || preview) return
    try {
      localStorage.setItem(CART_KEY(slug), JSON.stringify(cart))
    } catch {}
  }, [slug, cart, loaded, preview])

  const counts = !preview && !table && Boolean(slug)
  const send = React.useCallback((kind: string, productId?: string) => counts && track(slug, { kind, productId, ...(kind === "VIEW" ? { ref: document.referrer || null, search: location.search || null } : {}) }), [slug, counts])
  React.useEffect(() => void send("VIEW"), [send])

  const change = (p: StoreProduct, n: number, key = p.id) => {
    if (n > (cart[key] ?? 0)) send("CART", p.id)
    setCart((c) => {
      const next = { ...c }
      // Lo que queda se reparte entre las líneas del mismo producto (con distintos agregados).
      const others = inCart(c, p.id) - (c[key] ?? 0)
      if (n <= 0) delete next[key]
      else next[key] = Math.min(p.max - others, n)
      if (next[key] !== undefined && next[key] <= 0) delete next[key]
      return next
    })
  }

  // ── Pedidos anteriores ──
  const [recent, setRecent] = React.useState<RecentOrder[]>([])
  React.useEffect(() => {
    if (preview) return
    const saved = readRecent(slug)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setRecent(saved)
    if (!saved.length) return
    let alive = true
    // Los pedidos que el negocio eliminó dejan de aparecer.
    existingStoreOrders(slug, saved.map((o) => o.track))
      .then((tracks) => {
        const keep = saved.filter((o) => tracks.includes(o.track))
        if (!alive || keep.length === saved.length) return
        writeRecent(slug, keep)
        setRecent(keep)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [slug, preview])

  // ── Catálogo ──
  const items = React.useMemo(() => groupProducts(products), [products])
  const price = React.useMemo(() => pricing(data.promotions, money, now, timezone), [data.promotions, money, now, timezone])
  const [query, setQuery] = React.useState("")
  const found = query.trim() ? items.filter((i) => matches(i, query)) : null
  const view = config.layout === "auto" ? (items.filter((i) => i.options.some((o) => o.photos.length)).length * 2 >= items.length ? "fotos" : "carta") : config.layout
  const categories = [...new Set(items.map((i) => i.category))].sort((a, b) => (a === null ? 1 : b === null ? -1 : 0))
  const pick = (ids: string[], max: number) => {
    const out: StoreItem[] = []
    for (const id of ids) {
      const item = items.find((i) => i.options.some((o) => o.id === id))
      if (item && !out.includes(item)) out.push(item)
    }
    return out.slice(0, max)
  }
  const best = pick(data.best, 6)
  const rows: Record<"destacados" | "ofertas" | "vendidos", { title: string; items: StoreItem[] }> = {
    destacados: { title: "Destacados", items: pick(config.featured, 12) },
    ofertas: { title: "Ofertas", items: items.filter((i) => i.options.some((o) => price.badge(o))).slice(0, 9) },
    vendidos: { title: "Lo más vendido", items: best.length >= 3 ? best : [] },
  }
  // Si todo el catálogo está en oferta, una sección aparte repetiría lo mismo.
  if (rows.ofertas.items.length === items.length) rows.ofertas.items = []

  // ── Ficha del producto ──
  const [detail, setDetail] = React.useState<{ item: StoreItem; at: string | null } | null>(() => {
    const item = openProductId ? items.find((i) => i.options.some((o) => o.id === openProductId)) : null
    return item ? { item, at: openProductId } : null
  })
  React.useEffect(() => {
    if (openProductId && !products.some((p) => p.id === openProductId)) toast.info("Ese producto ya no está disponible. Mira los demás.")
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /** La dirección de la página lleva el producto abierto, para poder copiarla. */
  const setUrlProduct = (id: string | null) => {
    if (preview) return
    try {
      const url = new URL(window.location.href)
      if (id) url.searchParams.set("p", id)
      else url.searchParams.delete("p")
      window.history.replaceState(window.history.state, "", url)
    } catch {}
  }
  const open = (item: StoreItem) => {
    setDetail({ item, at: null })
    setUrlProduct(item.options[0].id)
    send("PRODUCT", item.options[0].id)
  }
  async function share(p: StoreProduct) {
    if (preview) return void toast.info("En tu tienda publicada, aquí se comparte el enlace de este producto.")
    const url = `${window.location.origin}/tienda/${slug}?p=${encodeURIComponent(p.id)}`
    if (window.matchMedia?.("(pointer: coarse)").matches && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: p.name, text: `${p.name} · ${money(p.price)} en ${business.name}`, url })
        return
      } catch (error) {
        // La persona cerró el menú: no hay nada que avisar.
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Enlace copiado")
    } catch {
      toast.info(url, { description: "Copia este enlace para compartir el producto.", duration: 15000 })
    }
  }

  // ── Total ──
  const lines: CartLine[] = products.flatMap((p) =>
    Object.entries(cart).flatMap(([key, quantity]) => {
      const { productId, ids } = readCartKey(key)
      const choice = productId === p.id ? pickAddons(p.addons, ids) : null
      if (!choice || "error" in choice) return []
      // El tope de cada línea: lo que queda menos lo que llevan las otras líneas del mismo producto.
      const max = p.max - (inCart(cart, p.id) - quantity)
      return [{ ...p, key, addonIds: choice.ids, name: withAddons(p.name, choice.label), price: p.price + choice.extra, max, quantity: Math.min(quantity, max) }]
    }),
  )
  const gross = lines.reduce((s, l) => s + lineTotal(l.quantity, l.price), 0)
  const promo = applyPromotions(
    lines.map((l) => ({ key: l.key, productId: l.id, categoryId: l.categoryId, quantity: l.quantity, unitPrice: l.price })),
    data.promotions,
    { now, timezone, channel: "online" },
  )
  const total = gross - promo.discount
  const count = itemCount(lines)
  const hints = lines.flatMap((l) => {
    const h = price.hint(l, l.quantity)
    return h ? [{ id: l.key, text: `${l.name}: ${h.charAt(0).toLowerCase()}${h.slice(1)}` }] : []
  })
  const [checkout, setCheckout] = React.useState(false)
  const [done, setDone] = React.useState<Done | null>(null)

  // ── Qué se muestra ──
  const opening = storeOpen(config.hours, now, timezone)
  const paused = Boolean(opening && !opening.open && !config.ordersWhenClosed && !table)
  const sells = products.length > 0
  const books = Boolean(booking) && !table
  const [tab, setTab] = React.useState<"productos" | "reservas">(() => (openProductId ? "productos" : (startTab ?? (config.home === "productos" ? "productos" : "reservas"))))
  const showing = books && (!sells || tab === "reservas") ? "reservas" : "productos"
  const feeFrom = config.zones.length ? Math.min(...config.zones.map((z) => z.fee)) : null
  const receive = table
    ? `Pedido para ${table}`
    : !sells
      ? null
      : !config.delivery
        ? "Retiro en el local"
        : `${feeFrom === null ? "Despacho" : feeFrom ? `Despacho desde ${money(feeFrom)}` : "Despacho gratis en algunas zonas"}${config.pickup ? " y retiro" : ""}`
  const hours = hoursLines(config.hours)
  const about = config.about || config.address || config.phone || config.instagram || hours.length

  const start = () => {
    if (preview) return void toast.info("Esto es la vista previa: en tu tienda publicada, aquí se hace el pedido.")
    send("CHECKOUT")
    setCheckout(true)
  }
  const orderButton = "h-12 rounded-md bg-[var(--brand)] px-5 font-semibold text-[var(--brand-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50"
  const heading = "text-2xl leading-tight [font-family:var(--store-font)] sm:text-3xl"
  const catalog = { view, price, cart, onChange: change, onOpen: open } as const
  const banner = config.banner
  const slogan = table ? "Pide desde tu mesa" : business.title

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="bg-[var(--brand)] text-[var(--brand-foreground)]">
        <div className={cn("mx-auto max-w-6xl", banner && "lg:grid lg:grid-cols-2")}>
          {banner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={banner} alt="" fetchPriority="high" className="h-44 w-full object-cover sm:h-64 lg:order-last lg:h-full lg:max-h-96 lg:min-h-80" />
          ) : null}
          <div className={cn("px-4 py-6 sm:px-6", banner ? "lg:flex lg:flex-col lg:justify-center lg:py-12" : "sm:py-10")}>
            <div className="flex items-center gap-3">
              <BusinessLogo businessId={business.id} name={business.name} logoUpdatedAt={business.logoUpdatedAt} className={cn("rounded-md", business.logoUpdatedAt ? "bg-white" : "bg-[var(--brand-foreground)] text-[var(--brand)]", slogan ? "size-11 text-sm" : "size-16 text-xl")} />
              <h1 className={cn("min-w-0 [font-family:var(--store-font)]", slogan ? "text-xl leading-tight" : "text-4xl leading-[1.05] text-balance sm:text-5xl")}>{business.name}</h1>
            </div>
            {slogan ? <p className="mt-5 max-w-[16ch] text-4xl leading-[1.05] text-balance [font-family:var(--store-font)] sm:text-5xl">{slogan}</p> : null}
            {business.message ? <p className="mt-3 max-w-prose text-pretty">{business.message}</p> : null}
          </div>
        </div>
      </header>

      {opening || receive || config.address ? (
        <div className="border-b">
          <ul className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-1.5 px-4 py-3 text-sm sm:px-6">
            {opening ? (
              <li className={cn("flex items-center gap-1.5 font-medium", opening.open ? "text-success" : "text-warning")}>
                <Clock className="size-4" aria-hidden />
                {opening.label}
              </li>
            ) : null}
            {receive ? (
              <li className="flex items-center gap-1.5">
                <Truck className="size-4 text-muted-foreground" aria-hidden />
                {receive}
              </li>
            ) : null}
            {config.address ? (
              <li className="flex items-center gap-1.5">
                <MapPin className="size-4 text-muted-foreground" aria-hidden />
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(config.address)}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {config.address}
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {recent.length ? (
        <div className="border-b bg-[var(--brand-soft)]">
          <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-6">
            <PackageSearch className="size-4" aria-hidden />
            {recent.map((o) => (
              <a key={o.track} href={orderTrackPath(o.track)} className="font-semibold text-primary underline underline-offset-4">
                Ver en qué va tu pedido {o.code}
              </a>
            ))}
          </p>
        </div>
      ) : null}

      {books && sells ? (
        <div className="mx-auto flex w-full max-w-6xl gap-6 px-4 pt-4 sm:px-6" role="tablist" aria-label="Qué quieres hacer">
          {(config.home === "productos" ? (["productos", "reservas"] as const) : (["reservas", "productos"] as const)).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={showing === t} onClick={() => setTab(t)} className={cn("border-b-3 pb-2 text-lg", showing === t ? "border-[var(--brand)] font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {t === "productos" ? "Productos" : "Reservar hora"}
            </button>
          ))}
        </div>
      ) : null}

      {/* Las dos se mantienen armadas: ni el carro ni la reserva a medias se pierden al cambiar. */}
      {booking && books ? (
        <main hidden={showing !== "reservas"} className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
          <BookingFlow slug={slug} businessName={business.name} currency={currency} preview={preview} changeHours={config.bookingChanges ? config.bookingChangeHours : null} {...booking} />
        </main>
      ) : null}

      {sells ? (
        <main hidden={showing !== "productos"} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 sm:px-6">
          <Toolbar query={query} setQuery={setQuery} categories={found ? [] : categories} />
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
            <div className="min-w-0 space-y-12 pt-4">
              {found ? (
                found.length ? (
                  <Catalog items={found} {...catalog} />
                ) : (
                  <div className="py-10">
                    <p>No hay nada con “{query.trim()}”.</p>
                    <button type="button" onClick={() => setQuery("")} className="mt-2 font-semibold text-primary underline underline-offset-4">
                      Ver todos los productos
                    </button>
                  </div>
                )
              ) : (
                config.sections.map((s, i) => {
                  if (!s.on || s.id === "nosotros") return null
                  if (s.id === "catalogo") {
                    return categories.map((c, n) => (
                      <section key={c ?? "otros"} id={anchor(n)} data-cat={n} className="scroll-mt-32">
                        <h2 className={cn(heading, "mb-4")}>{c ?? (categories.length > 1 ? "Otros" : "Productos")}</h2>
                        <Catalog items={items.filter((x) => x.category === c)} {...catalog} eager={i === 0 && n === 0} />
                      </section>
                    ))
                  }
                  const row = rows[s.id]
                  return row.items.length ? (
                    <section key={s.id}>
                      <h2 className={cn(heading, "mb-4")}>{row.title}</h2>
                      <Catalog items={row.items} {...catalog} eager={i === 0} />
                    </section>
                  ) : null
                })
              )}
            </div>
            <aside className="hidden lg:block" aria-label="Tu pedido">
              <div className="sticky top-20 mt-4 max-h-[calc(100dvh-6rem)] overflow-y-auto border-t-4 border-[var(--brand)] bg-[var(--brand-soft)] p-5">
                <h2 className="text-xl [font-family:var(--store-font)]">Tu pedido</h2>
                {lines.length ? (
                  <>
                    <CartLines lines={lines} money={money} onChange={change} />
                    {promo.applied.map((p) => (
                      <p key={p.promotionId} className="flex justify-between gap-3 py-1 text-sm text-success">
                        <span>{p.name}</span>
                        <span className="tabular">−{money(p.amount)}</span>
                      </p>
                    ))}
                    {hints.map((h) => (
                      <p key={h.id} className="py-1 text-sm font-medium text-primary">
                        {h.text}
                      </p>
                    ))}
                    <p className="mt-2 mb-4 flex items-baseline justify-between border-t pt-3">
                      <span>Total</span>
                      <span className="tabular text-2xl font-semibold">{money(total)}</span>
                    </p>
                    <button type="button" className={cn(orderButton, "w-full")} onClick={start} disabled={paused}>
                      {paused ? "Cerrado por ahora" : "Hacer pedido"}
                    </button>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Agrega productos con el botón + y aquí ves el total.</p>
                )}
              </div>
            </aside>
          </div>
        </main>
      ) : null}
      {!sells && !books ? <p className="mx-auto w-full max-w-6xl flex-1 px-4 py-16 sm:px-6">{preview ? "Aquí van tus productos con precio y stock. Agrégalos en Productos." : "Por ahora no hay productos publicados. Vuelve pronto."}</p> : null}

      {about && !found && config.sections.find((s) => s.id === "nosotros")?.on ? (
        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div>
              <h2 className={heading}>{business.name}</h2>
              {config.about ? <p className="mt-3 max-w-prose leading-relaxed whitespace-pre-line">{config.about}</p> : null}
              <ul className="mt-5 space-y-2 text-sm">
                {config.address ? (
                  <li className="flex gap-2">
                    <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
                    {config.address}
                  </li>
                ) : null}
                {config.phone ? (
                  <li className="flex gap-2">
                    <Phone className="size-4 shrink-0 text-primary" aria-hidden />
                    <a href={`tel:${config.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
                      {config.phone}
                    </a>
                  </li>
                ) : null}
                {config.instagram ? (
                  <li className="flex gap-2">
                    <AtSign className="size-4 shrink-0 text-primary" aria-hidden />
                    <a href={`https://www.instagram.com/${config.instagram}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      Instagram: {config.instagram}
                    </a>
                  </li>
                ) : null}
              </ul>
            </div>
            {hours.length ? (
              <div>
                <h3 className="font-semibold">Horario</h3>
                <dl className="mt-3 text-sm">
                  {hours.map((h) => (
                    <div key={h.days} className="flex justify-between gap-4 border-b py-2">
                      <dt>{h.days}</dt>
                      <dd className="tabular">{h.time}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <footer className={cn("border-t py-6 text-sm", count && showing === "productos" && "max-lg:pb-28")}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          {business.whatsapp ? (
            <a href={whatsappLink(business.whatsapp, `¡Hola, ${business.name}! Te escribo desde tu tienda.`)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 font-medium hover:underline">
              <WhatsAppIcon className="size-5 text-[#128c4a]" />
              Escribir por WhatsApp
            </a>
          ) : null}
          <Link href="/?utm_source=tienda" target="_blank" className="text-xs text-muted-foreground hover:underline">
            Tienda hecha con OrdenSimple
          </Link>
        </div>
      </footer>

      {detail ? (
        <ProductSheet
          key={detail.item.key}
          item={detail.item}
          startAt={detail.at}
          price={price}
          cart={cart}
          onChange={change}
          onSelect={(p) => setUrlProduct(p.id)}
          onShare={(p) => void share(p)}
          onClose={() => {
            setDetail(null)
            setUrlProduct(null)
          }}
        />
      ) : null}

      {count && showing === "productos" ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <div className="flex items-center gap-4">
            <p className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">
                {count} {count === 1 ? "producto" : "productos"}
              </span>
              <span className="tabular text-xl font-semibold">{money(total)}</span>
              {promo.discount ? <s className="tabular ml-2 text-sm text-muted-foreground">{money(gross)}</s> : null}
            </p>
            <button type="button" className={orderButton} onClick={start} disabled={paused}>
              {paused ? "Cerrado por ahora" : "Ver mi pedido"}
            </button>
          </div>
        </div>
      ) : null}

      {checkout ? (
        <Checkout
          table={table}
          slug={slug}
          businessName={business.name}
          money={money}
          lines={lines}
          gross={gross}
          promos={promo.applied}
          hints={hints}
          total={total}
          coupons={data.coupons}
          payRule={table ? null : data.payRule}
          config={config}
          closed={opening && !opening.open && !table ? opening.label : null}
          onChange={change}
          done={done}
          onDone={(d) => {
            setDone(d)
            setCart({})
            const list = [{ code: d.code, track: d.track, at: Date.now() }, ...readRecent(slug)].slice(0, 3)
            writeRecent(slug, list)
            setRecent(list)
          }}
          onClose={() => {
            setCheckout(false)
            setDone(null)
          }}
        />
      ) : null}
    </div>
  )
}

/** Buscador y categorías, siempre a mano. La categoría que se está mirando queda marcada. */
function Toolbar({ query, setQuery, categories }: { query: string; setQuery: (q: string) => void; categories: (string | null)[] }) {
  const [active, setActive] = React.useState(0)
  const nav = React.useRef<HTMLElement>(null)
  const key = categories.join("|")
  React.useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("[data-cat]")]
    if (!sections.length) return
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.cat))), { rootMargin: "-25% 0px -65% 0px" })
    sections.forEach((s) => seen.observe(s))
    return () => seen.disconnect()
  }, [key])
  React.useEffect(() => {
    const el = nav.current?.children[active] as HTMLElement | undefined
    if (el && nav.current) nav.current.scrollTo({ left: el.offsetLeft - 16 })
  }, [active])
  return (
    <div className="sticky top-0 z-20 -mx-4 bg-background px-4 pt-4 sm:-mx-6 sm:px-6">
      <div className="border-b lg:flex lg:items-end lg:gap-8">
        <div className="relative lg:order-last lg:mb-2 lg:w-80 lg:shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar productos"
            className="h-11 w-full rounded-md bg-muted pr-10 pl-9 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Borrar la búsqueda" className="absolute top-0 right-0 flex size-11 items-center justify-center">
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {categories.length > 1 ? (
          <nav ref={nav} aria-label="Categorías" className="relative -mx-4 mt-2 flex min-w-0 flex-1 gap-6 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
            {categories.map((c, i) => (
              <a key={c ?? "otros"} href={`#${anchor(i)}`} aria-current={active === i ? "true" : undefined} className={cn("shrink-0 border-b-3 py-2.5 text-[15px]", active === i ? "border-[var(--brand)] font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {c ?? "Otros"}
              </a>
            ))}
          </nav>
        ) : (
          <div className="h-3 flex-1" />
        )}
      </div>
    </div>
  )
}
