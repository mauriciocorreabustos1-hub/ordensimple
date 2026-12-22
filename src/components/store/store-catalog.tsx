"use client"

import * as React from "react"
import { Minus, Plus } from "lucide-react"
import { allowsDecimals, formatQuantity, lineTotal, roundQuantity, SALE_UNIT_INFO, saleUnitOf } from "@/lib/units"
import { promoActive, promoBadge, promoHint, type PromoRule } from "@/lib/promotions"
import { cn } from "@/lib/utils"
import type { StoreProduct } from "@/server/store-page"
import { readCartKey } from "@/lib/addons"

/** Cuánto lleva de un producto, sumando sus líneas con distintos agregados. */
export const inCart = (cart: Record<string, number>, productId: string) =>
  Object.entries(cart).reduce((s, [key, n]) => s + (readCartKey(key).productId === productId ? n : 0), 0)
const linesOf = (cart: Record<string, number>, productId: string) => Object.keys(cart).filter((key) => readCartKey(key).productId === productId).length

/** Lo que se ve como una sola ficha: un producto, o todas las variantes (tallas, colores, sabores) de uno. */
export type StoreItem = { key: string; name: string; category: string | null; options: StoreProduct[] }

/** "Polera · Talla M" y "Polera · Talla L" son una sola ficha: "Polera". */
export function groupProducts(products: StoreProduct[]): StoreItem[] {
  const items = new Map<string, StoreItem>()
  for (const p of products) {
    const key = p.group ?? p.id
    const tail = p.group && p.variant ? ` · ${p.variant}` : ""
    const found = items.get(key)
    if (found) found.options.push(p)
    else items.set(key, { key, name: tail && p.name.endsWith(tail) ? p.name.slice(0, -tail.length) : p.name, category: p.category, options: [p] })
  }
  // "6 porciones" antes que "12 porciones".
  for (const item of items.values()) item.options.sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? "", "es", { numeric: true }))
  return [...items.values()]
}

/** Sin tildes ni mayúsculas, para buscar. */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

export function matches(item: StoreItem, query: string) {
  const text = plain([item.name, item.category, ...item.options.flatMap((o) => [o.variant, o.description])].filter(Boolean).join(" "))
  return plain(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word))
}

/** De a cuánto suben y bajan los botones: de a uno, o de a un cuarto de kilo o litro, o medio metro. */
export const stepOf = (unit: string) => ({ u: 1, kg: 0.25, l: 0.25, m: 0.5 })[saleUnitOf(unit)]
export const nextQuantity = (p: StoreProduct, n: number) => Math.min(p.max, roundQuantity(n + stepOf(p.unit), p.unit))
export const prevQuantity = (p: StoreProduct, n: number) => Math.max(0, roundQuantity(n - stepOf(p.unit), p.unit))
/** "/ kilo" cuando el precio es por medida. */
export const perUnit = (unit: string) => (allowsDecimals(unit) ? ` / ${SALE_UNIT_INFO[saleUnitOf(unit)].per}` : "")

export type Pricing = {
  money: (n: number) => string
  /** Etiqueta de la promoción que le toca ("2×1", "−20 %"), si hay una vigente. */
  badge: (p: StoreProduct) => string | null
  /** El precio con el descuento ya aplicado, si es un porcentaje. */
  sale: (p: StoreProduct) => number | null
  /** "Agrega 1 más y te sale gratis". */
  hint: (p: StoreProduct, quantity: number) => string | null
}

export function pricing(rules: PromoRule[], money: Pricing["money"], now: Date, timezone: string): Pricing {
  const live = rules.filter((r) => r.online && promoActive(r, now, timezone))
  // La primera que le corresponda se muestra; al sumar el carro siempre se aplica la mejor.
  const ruleOf = (p: StoreProduct) => {
    const mine = live.filter((x) => x.scope === "ALL" || (x.scope === "PRODUCTS" && x.productIds.includes(p.id)) || (x.scope === "CATEGORY" && x.categoryId !== null && x.categoryId === p.categoryId))
    return mine.filter((r) => r.kind === "PERCENT").sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0))[0] ?? mine[0]
  }
  return {
    money,
    badge: (p) => {
      const r = ruleOf(p)
      return r ? promoBadge(r) : null
    },
    sale: (p) => {
      const r = ruleOf(p)
      return r?.kind === "PERCENT" && r.percent ? p.price - Math.round((p.price * r.percent) / 100) : null
    },
    hint: (p, quantity) => {
      const r = ruleOf(p)
      return r ? promoHint(r, quantity) : null
    },
  }
}

/** Foto de un producto; sin foto, su inicial en grande sobre el tono suave de la marca. */
export function StorePhoto({ url, name, eager, className }: { url: string | undefined; name: string; eager?: boolean; className?: string }) {
  return url ? (
    // Las fotos ya vienen achicadas y servidas por la red de Vercel.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} loading={eager ? "eager" : "lazy"} decoding="async" className={cn("bg-muted object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("flex items-center justify-center bg-[var(--brand-soft)] text-5xl text-primary/35 [font-family:var(--store-font)]", className)}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

function Price({ item, price: { money, sale }, className }: { item: StoreItem; price: Pricing; className?: string }) {
  const cheap = item.options.reduce((a, b) => (b.price < a.price ? b : a))
  const off = sale(cheap)
  const varies = item.options.some((o) => o.price !== cheap.price)
  return (
    <span className={cn("tabular block", className)}>
      {varies ? <span className="text-sm font-normal text-muted-foreground">Desde </span> : null}
      <span className="font-semibold">{money(off ?? cheap.price)}</span>
      <span className="text-sm font-normal text-muted-foreground">{perUnit(cheap.unit)}</span>
      {off !== null ? (
        <s className="ml-1.5 text-sm font-normal text-muted-foreground">
          <span className="sr-only">Antes </span>
          {money(cheap.price)}
        </s>
      ) : null}
    </span>
  )
}

/** − cantidad +. */
export function Stepper({ product: p, quantity, onChange, className }: { product: StoreProduct; quantity: number; onChange: (n: number) => void; className?: string }) {
  const button = "flex size-10 shrink-0 items-center justify-center rounded-[inherit] disabled:opacity-35"
  return (
    <div className={cn("flex items-center justify-between rounded-md bg-[var(--brand)] text-[var(--brand-foreground)]", className)}>
      <button type="button" className={button} aria-label={`Quitar ${p.name}`} onClick={() => onChange(prevQuantity(p, quantity))}>
        <Minus className="size-4" />
      </button>
      <span className="tabular min-w-6 text-center text-sm font-semibold whitespace-nowrap" aria-live="polite">
        {formatQuantity(quantity, p.unit)}
      </span>
      <button type="button" className={button} aria-label={`Agregar más ${p.name}`} onClick={() => onChange(nextQuantity(p, quantity))} disabled={quantity >= p.max}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}

export type CatalogProps = {
  items: StoreItem[]
  /** Con foto, en grilla; o como carta, en lista. */
  view: "fotos" | "carta"
  price: Pricing
  cart: Record<string, number>
  /** `key`: la línea del carro (el producto con sus agregados). Sin ella, el producto solo. */
  onChange: (p: StoreProduct, n: number, key?: string) => void
  onOpen: (item: StoreItem) => void
  /** La primera sección carga sus fotos de inmediato. */
  eager?: boolean
}

/** Agregar directo, o abrir la ficha si hay que elegir la variante o el peso. */
function AddButton({ item, cart, onChange, onOpen, floating }: Pick<CatalogProps, "cart" | "onChange" | "onOpen"> & { item: StoreItem; floating?: boolean }) {
  const p = item.options[0]
  const lines = item.options.reduce((s, o) => s + linesOf(cart, o.id), 0)
  const choose = item.options.length > 1 || allowsDecimals(p.unit) || p.addons.length > 0
  if (!choose && cart[p.id]) return <Stepper product={p} quantity={cart[p.id]} onChange={(n) => onChange(p, n)} className={floating ? "absolute inset-x-2 bottom-2 shadow-md" : "w-28"} />
  return (
    <button
      type="button"
      onClick={() => (choose ? onOpen(item) : onChange(p, 1))}
      aria-label={choose ? `Elegir ${item.name}` : `Agregar ${item.name}`}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-md bg-[var(--brand)] text-[var(--brand-foreground)] transition-transform active:scale-90",
        floating && "absolute right-2 bottom-2 shadow-md",
      )}
    >
      {lines ? <span className="tabular text-sm font-semibold">{lines}</span> : <Plus className="size-5" />}
    </button>
  )
}

export function Catalog({ items, view, price, cart, onChange, onOpen, eager }: CatalogProps) {
  if (view === "carta") {
    return (
      <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {items.map((item) => {
          const p = item.options[0]
          const badge = price.badge(p)
          const hint = price.hint(p, inCart(cart, p.id))
          const photo = item.options.find((o) => o.photos.length)?.photos[0]
          return (
            <li key={item.key} className="flex items-start gap-3 border-b py-3.5">
              <button type="button" onClick={() => onOpen(item)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                {photo ? <StorePhoto url={photo} name={item.name} className="size-16 shrink-0 rounded-md" /> : null}
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug font-medium">
                    {item.name}
                    {badge ? <span className="ml-2 bg-[var(--brand)] px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-[var(--brand-foreground)]">{badge}</span> : null}
                  </span>
                  {p.description ? <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted-foreground">{p.description}</span> : null}
                  <Price item={item} price={price} className="mt-1" />
                  {hint ? <span className="mt-0.5 block text-sm font-medium text-primary">{hint}</span> : null}
                </span>
              </button>
              <AddButton item={item} cart={cart} onChange={onChange} onOpen={onOpen} />
            </li>
          )
        })}
      </ul>
    )
  }
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5">
      {items.map((item, i) => {
        const p = item.options[0]
        const badge = price.badge(p)
        const hint = price.hint(p, inCart(cart, p.id))
        return (
          <li key={item.key} className="flex flex-col">
            <div className="relative">
              <button type="button" onClick={() => onOpen(item)} tabIndex={-1} aria-hidden className="block w-full overflow-hidden rounded-md">
                <StorePhoto url={item.options.find((o) => o.photos.length)?.photos[0]} name={item.name} eager={eager && i < 4} className="aspect-square w-full" />
              </button>
              {badge ? <span className="absolute top-2 left-0 bg-[var(--brand)] px-2 py-1 text-xs font-semibold text-[var(--brand-foreground)]">{badge}</span> : null}
              <AddButton item={item} cart={cart} onChange={onChange} onOpen={onOpen} floating />
            </div>
            <button type="button" onClick={() => onOpen(item)} className="mt-2.5 block text-left">
              <span className="line-clamp-2 leading-snug">{item.name}</span>
              <Price item={item} price={price} className="mt-1" />
              {item.options.length > 1 ? <span className="mt-0.5 block text-sm text-muted-foreground">{item.options.length} opciones</span> : null}
              {hint ? <span className="mt-0.5 block text-sm font-medium text-primary">{hint}</span> : null}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Una línea del pedido: el producto (con sus agregados en el nombre y el precio) y cuánto lleva. */
export type CartLine = StoreProduct & { quantity: number; key: string; addonIds: string[] }

/** Lo que lleva el pedido, con sus cantidades para corregir. */
export function CartLines({ lines, money, onChange }: { lines: CartLine[]; money: Pricing["money"]; onChange: (p: StoreProduct, n: number, key?: string) => void }) {
  return (
    <ul className="divide-y">
      {lines.map((l) => (
        <li key={l.key} className="flex items-center gap-3 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-snug">{l.name}</span>
            <span className="tabular text-sm font-semibold">{money(lineTotal(l.quantity, l.price))}</span>
          </span>
          <Stepper product={l} quantity={l.quantity} onChange={(n) => onChange(l, n, l.key)} className="w-30" />
        </li>
      ))}
    </ul>
  )
}
