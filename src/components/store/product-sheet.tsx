"use client"

import * as React from "react"
import { Check, Share2, X } from "lucide-react"
import { allowsDecimals, formatQuantity, lineTotal } from "@/lib/units"
import { cn } from "@/lib/utils"
import type { StoreProduct } from "@/server/store-page"
import { inCart, perUnit, Stepper, StorePhoto, type Pricing, type StoreItem } from "@/components/store/store-catalog"
import { addonRule, cartKey, pickAddons } from "@/lib/addons"

/** "Usos" o "Beneficios": un punto por cada línea que escribió el negocio. */
function SheetList({ title, text }: { title: string; text: string }) {
  const items = text.split("\n").map((l) => l.replace(/^[-•*·\s]+/, "").trim()).filter(Boolean)
  if (!items.length) return null
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2 text-sm leading-snug text-muted-foreground">
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Las fotos del producto: se deslizan con el dedo y, si hay más de una, abajo están las miniaturas. */
function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const track = React.useRef<HTMLDivElement>(null)
  const [at, setAt] = React.useState(0)
  const go = (i: number) => {
    const el = track.current
    if (el) el.scrollTo({ left: el.clientWidth * i, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }
  return (
    <div className="sm:sticky sm:top-0">
      <div
        ref={track}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
      >
        {photos.map((url, i) => (
          <StorePhoto key={url} url={url} name={i ? `${name}, foto ${i + 1}` : name} eager={i === 0} className="aspect-square w-full shrink-0 snap-center max-sm:max-h-[46dvh]" />
        ))}
      </div>
      {photos.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto p-3">
          {photos.map((url, i) => (
            <button key={url} type="button" onClick={() => go(i)} aria-label={`Ver foto ${i + 1}`} aria-current={at === i} className={cn("shrink-0 rounded-md p-0.5 ring-2", at === i ? "ring-primary" : "ring-transparent")}>
              <StorePhoto url={url} name="" className="size-12 rounded-[5px]" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

const WEIGHTS: Record<string, number[]> = { kg: [0.25, 0.5, 1, 2], l: [0.25, 0.5, 1, 2], m: [0.5, 1, 2, 5] }

/** Ficha del producto: fotos, variantes, cantidad (o peso) y descripción. */
export function ProductSheet({
  item,
  startAt,
  price,
  cart,
  onChange,
  onSelect,
  onShare,
  onClose,
}: {
  item: StoreItem
  /** Variante con que se abre (la del enlace compartido). */
  startAt: string | null
  price: Pricing
  cart: Record<string, number>
  onChange: (p: StoreProduct, n: number, key?: string) => void
  /** Al cambiar de variante, para que la dirección de la página la recuerde. */
  onSelect: (p: StoreProduct) => void
  onShare: (p: StoreProduct) => void
  onClose: () => void
}) {
  const [id, setId] = React.useState(() => item.options.find((o) => o.id === startAt)?.id ?? item.options.find((o) => inCart(cart, o.id))?.id ?? item.options[0].id)
  const p = item.options.find((o) => o.id === id) ?? item.options[0]
  const panel = React.useRef<HTMLDivElement>(null)
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const onEscape = React.useEffectEvent(onClose)
  React.useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onEscape()
      if (e.key !== "Tab" || !panel.current) return
      // El foco no se sale de la ficha mientras está abierta.
      const all = [...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],input")]
      const edge = e.shiftKey ? all[0] : all[all.length - 1]
      if (document.activeElement === edge) {
        e.preventDefault()
        ;(e.shiftKey ? all[all.length - 1] : all[0])?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    // Que la página de atrás no se desplace mientras la ficha está abierta.
    const before = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = before
      back?.focus?.()
    }
  }, [])

  const photos = p.photos.length ? p.photos : (item.options.find((o) => o.photos.length)?.photos ?? [])
  // Agregados: lo elegido arma la línea del carro (el mismo producto con otros agregados es otra línea).
  const [chosen, setChosen] = React.useState<string[]>([])
  const [needs, setNeeds] = React.useState<string | null>(null)
  const choice = pickAddons(p.addons, chosen)
  const ready = !("error" in choice)
  const extra = ready ? choice.extra : p.addons.flatMap((g) => g.options).reduce((s, o) => s + (chosen.includes(o.id) ? o.price : 0), 0)
  const key = ready ? cartKey(p.id, choice.ids) : null
  const n = key ? (cart[key] ?? 0) : 0
  const room = p.max - (inCart(cart, p.id) - n)
  const toggle = (groupId: string, optionId: string) => {
    const g = p.addons.find((x) => x.id === groupId)!
    const mine = g.options.map((o) => o.id)
    setNeeds(null)
    setChosen((c) => {
      if (c.includes(optionId)) return c.filter((x) => x !== optionId)
      // Si el grupo es de una sola opción, la nueva reemplaza a la anterior.
      if (g.max === 1) return [...c.filter((x) => !mine.includes(x)), optionId]
      return c.filter((x) => mine.includes(x)).length >= g.max ? c : [...c, optionId]
    })
  }
  const add = (q: number) => {
    if (!key) return setNeeds("error" in choice ? choice.error : null)
    onChange(p, Math.min(q, room), key)
  }
  const off = price.sale(p)
  const badge = price.badge(p)
  const hint = price.hint(p, n)
  const byWeight = allowsDecimals(p.unit)
  const amounts = (WEIGHTS[p.unit] ?? []).filter((w) => w <= p.max)
  const cta = "h-12 w-full rounded-md bg-[var(--brand)] px-4 text-base font-semibold text-[var(--brand-foreground)]"
  const icon = "flex size-10 items-center justify-center rounded-full bg-background shadow-md"

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="ficha-titulo">
      <button type="button" tabIndex={-1} aria-hidden className="absolute inset-0 cursor-default bg-black/55 animate-in fade-in" onClick={onClose} />
      <div ref={panel} className={cn("relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl bg-background animate-in slide-in-from-bottom-6 motion-reduce:animate-none sm:rounded-lg", photos.length ? "sm:max-w-4xl" : "sm:max-w-lg")}>
        <div className="absolute top-3 right-3 z-10 flex gap-2">
          <button type="button" onClick={() => onShare(p)} aria-label={`Compartir ${item.name}`} className={icon}>
            <Share2 className="size-4" />
          </button>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Cerrar" className={icon}>
            <X className="size-4" />
          </button>
        </div>
        <div className={cn("min-h-0 overflow-y-auto", photos.length && "sm:grid sm:grid-cols-2")}>
          {photos.length ? <Gallery key={photos[0]} photos={photos} name={item.name} /> : null}
          <div className="flex flex-col">
            <div className={cn("flex-1 space-y-5 p-5 sm:p-7", photos.length ? "sm:pt-16" : "pt-16")}>
              <div>
                {item.category ? <p className="text-sm text-muted-foreground">{item.category}</p> : null}
                <h2 id="ficha-titulo" className="text-2xl leading-tight text-balance [font-family:var(--store-font)] sm:text-3xl">
                  {item.name}
                </h2>
                <p className="tabular mt-2 text-xl font-semibold">
                  {price.money((off ?? p.price) + extra)}
                  <span className="text-base font-normal text-muted-foreground">{perUnit(p.unit)}</span>
                  {off !== null ? <s className="ml-2 text-base font-normal text-muted-foreground">{price.money(p.price)}</s> : null}
                  {badge ? <span className="ml-2 bg-[var(--brand)] px-2 py-1 align-middle text-sm text-[var(--brand-foreground)]">{badge}</span> : null}
                </p>
                {hint ? <p className="mt-1.5 text-sm font-medium text-primary">{hint}</p> : null}
              </div>

              {item.options.length > 1 ? (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Elige una opción</legend>
                  <div className="flex flex-wrap gap-2">
                    {item.options.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        aria-pressed={o.id === p.id}
                        onClick={() => {
                          setId(o.id)
                          setChosen([])
                          onSelect(o)
                        }}
                        className={cn("min-h-10 rounded-md border px-3.5 py-2 text-sm", o.id === p.id ? "border-primary font-semibold ring-1 ring-primary" : "hover:border-foreground/40")}
                      >
                        {o.variant}
                        {o.price !== p.price ? <span className="tabular ml-1.5 font-normal text-muted-foreground">{price.money(o.price)}</span> : null}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              {p.addons.map((g) => (
                <fieldset key={g.id}>
                  <legend className="mb-2 flex w-full items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">{g.name}</span>
                    <span className={cn("text-muted-foreground", g.min > 0 && "font-medium text-foreground")}>{addonRule(g)}</span>
                  </legend>
                  <div className="divide-y border-y">
                    {g.options.map((o) => {
                      const on = chosen.includes(o.id)
                      return (
                        <button key={o.id} type="button" role={g.max === 1 ? "radio" : "checkbox"} aria-checked={on} onClick={() => toggle(g.id, o.id)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left text-[15px]">
                          <span className={cn("flex size-5 shrink-0 items-center justify-center border-2", g.max === 1 ? "rounded-full" : "rounded-[4px]", on ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]" : "border-muted-foreground/50")}>
                            {on ? <Check className="size-3.5" strokeWidth={3} /> : null}
                          </span>
                          <span className="min-w-0 flex-1">{o.name}</span>
                          {o.price ? <span className="tabular text-muted-foreground">+{price.money(o.price)}</span> : null}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              ))}

              {byWeight ? (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">¿Cuánto quieres?</legend>
                  <div className="flex flex-wrap gap-2">
                    {amounts.map((w) => (
                      <button key={w} type="button" aria-pressed={n === w} onClick={() => add(w)} className={cn("min-h-10 rounded-md border px-3.5 py-2 text-left text-sm", n === w ? "border-primary font-semibold ring-1 ring-primary" : "hover:border-foreground/40")}>
                        {w < 1 && p.unit === "kg" ? `${w * 1000} g` : formatQuantity(w, p.unit)}
                        <span className="tabular ml-1.5 font-normal text-muted-foreground">{price.money(lineTotal(w, p.price + extra))}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              {p.description ? <p className="text-[15px] leading-relaxed whitespace-pre-line">{p.description}</p> : null}
              {p.uses ? <SheetList title="Usos" text={p.uses} /> : null}
              {p.benefits ? <SheetList title="Beneficios" text={p.benefits} /> : null}
              {p.max <= 5 ? <p className="text-sm font-medium text-warning">{!byWeight && p.max === 1 ? "Queda la última unidad" : `Quedan ${formatQuantity(p.max, p.unit)}${byWeight ? "" : " unidades"}`}</p> : null}
            </div>
            <div className="sticky bottom-0 border-t bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {needs ? (
                <p role="alert" className="mb-3 text-sm font-medium text-destructive">
                  {needs}
                </p>
              ) : null}
              {n ? (
                <div className="flex gap-3">
                  <Stepper product={{ ...p, max: room }} quantity={n} onChange={(q) => onChange(p, q, key!)} className="h-12 flex-1" />
                  <button type="button" onClick={onClose} className="h-12 flex-1 rounded-md border border-foreground font-semibold">
                    Seguir comprando
                  </button>
                </div>
              ) : (
                <button type="button" className={cn(cta, room <= 0 && "opacity-50")} disabled={room <= 0} onClick={() => add(byWeight ? (amounts.includes(1) ? 1 : (amounts[0] ?? p.max)) : 1)}>
                  {room <= 0 ? "Ya tienes todo lo que queda" : "Agregar al pedido"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
