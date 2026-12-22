"use client"

import * as React from "react"
import { CheckCircle2, CreditCard, Loader2, PackageSearch, Store, Truck } from "lucide-react"
import { AppModal } from "@/components/app/app-modal"
import { WhatsAppIcon } from "@/components/landing/social-links"
import { CartLines, type CartLine } from "@/components/store/store-catalog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { orderTrackPath, orderWhatsappText } from "@/lib/store"
import { minimumFor, zoneFee, type StoreConfig } from "@/lib/store-config"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"
import { payWebOrder } from "@/server/actions/online-payments"
import { createWebOrder, previewCoupon } from "@/server/actions/store"
import type { StoreProduct } from "@/server/store-page"

export type Done = { link: string; code: string; track: string }

/** El pedido: lo que lleva, cómo lo recibe, sus datos y el envío. */
export function Checkout({
  table,
  slug,
  businessName,
  money,
  lines,
  gross,
  hints,
  promos,
  total,
  coupons,
  payRule,
  config,
  closed,
  onChange,
  done,
  onDone,
  onClose,
}: {
  payRule: "ALL" | "DELIVERY" | null
  config: StoreConfig
  /** El local está cerrado ahora: cuándo abre (null si está abierto o no puso horario). */
  closed: string | null
  onChange: (p: StoreProduct, n: number, key?: string) => void
  table: string | null
  gross: number
  /** Promociones "2×1" a medias: qué le falta agregar para aprovecharlas. */
  hints: { id: string; text: string }[]
  promos: { promotionId: string; name: string; amount: number }[]
  coupons: boolean
  slug: string
  businessName: string
  money: (n: number) => string
  lines: CartLine[]
  total: number
  done: Done | null
  onDone: (d: Done) => void
  onClose: () => void
}) {
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [delivery, setDelivery] = React.useState(!config.pickup)
  const [address, setAddress] = React.useState("")
  const [zoneId, setZoneId] = React.useState("")
  const [note, setNote] = React.useState("")
  const [website, setWebsite] = React.useState("")
  // Lo fija el negocio: este pedido se paga online al hacerlo (el cliente no elige).
  const paying = payRule === "ALL" || (payRule === "DELIVERY" && delivery)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const [couponText, setCouponText] = React.useState("")
  const [coupon, setCoupon] = React.useState<{ code: string; percent: number | null; amount: number | null; minTotal: number } | null>(null)
  const [couponMsg, setCouponMsg] = React.useState<string | null>(null)
  const [checking, setChecking] = React.useState(false)
  // Si las promociones cambiaron mientras miraba: lo que vale ahora (lo calcula el servidor).
  const [changed, setChanged] = React.useState<{ promos: { name: string; amount: number }[]; coupon: { code: string; amount: number } | null; fee: number; total: number } | null>(null)
  const couponOff = coupon && total >= coupon.minTotal ? Math.min(total, coupon.percent ? Math.round((total * coupon.percent) / 100) : (coupon.amount ?? 0)) : 0
  const zone = delivery && !table ? (config.zones.find((z) => z.id === zoneId) ?? null) : null
  const fee = zone ? zoneFee(zone, total - couponOff) : 0
  const final = total - couponOff + fee
  const minimum = table ? 0 : minimumFor(config, zone)
  const missing = Math.max(0, minimum - total)
  // Si cambia lo que lleva o cómo lo recibe, el total nuevo que avisó el servidor deja de valer.
  const [asked, setAsked] = React.useState(final)
  if (asked !== final) {
    setAsked(final)
    setChanged(null)
  }

  async function applyCoupon() {
    if (!couponText.trim()) return
    setChecking(true)
    setCouponMsg(null)
    const r = await previewCoupon(slug, couponText)
    setChecking(false)
    if (!r.ok || !r.data) {
      setCoupon(null)
      return setCouponMsg(r.message ?? "Cupón no válido.")
    }
    setCoupon(r.data)
    setCouponMsg(total < r.data.minTotal ? `Este cupón es para compras desde ${money(r.data.minTotal)}.` : null)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (delivery && config.zones.length && !zone) return setError("Elige la zona del despacho.")
    if (delivery && address.trim().length < 5) return setError("Escribe la dirección para el despacho.")
    if (missing) return setError(`Te faltan ${money(missing)} para la compra mínima${zone ? ` de ${zone.name}` : ""}.`)
    startTransition(async () => {
      const r = await createWebOrder({
        slug,
        customerName: name,
        customerPhone: phone || undefined,
        customerEmail: email.trim() || undefined,
        delivery: table ? false : delivery,
        table: table ?? undefined,
        address: delivery ? address : undefined,
        zoneId: zone?.id,
        note: note || undefined,
        items: lines.map((l) => ({ productId: l.id, quantity: l.quantity, ...(l.addonIds.length ? { addons: l.addonIds } : {}) })),
        couponCode: coupon && couponOff ? coupon.code : undefined,
        // Lo que el cliente ve en pantalla (o el total nuevo, si ya se lo mostramos y lo aceptó).
        expectedTotal: changed ? changed.total : final,
        website: website || undefined,
      })
      if (!r.ok || !r.data) return setError(r.message ?? "No se pudo enviar el pedido.")
      if ("changed" in r.data) {
        setChanged({ promos: r.data.promos, coupon: r.data.coupon, fee: r.data.fee, total: r.data.total })
        return
      }
      const text = orderWhatsappText({
        businessName,
        customerName: name.trim(),
        customerPhone: phone.trim() || null,
        delivery,
        note: note.trim() || null,
        address: r.data.delivery?.address,
        zone: r.data.delivery?.zone,
        fee: r.data.delivery?.fee,
        items: r.data.items,
        total: money(r.data.total),
        money,
        code: r.data.code,
        promos: r.data.promos,
        coupon: r.data.coupon,
        table: r.data.table,
        trackUrl: `${window.location.origin}${orderTrackPath(r.data.track)}`,
      })
      const link = whatsappLink(r.data.whatsapp, text)
      onDone({ link, code: r.data.code, track: r.data.track })
      if (r.data.payNow) {
        // Pagar ahora: a Mercado Pago. Al volver, ve su pedido pagado (y el negocio recibe el aviso).
        const pay = await payWebOrder(r.data.track)
        if (pay.ok && pay.data) {
          window.location.href = pay.data.url
          return
        }
        setError(pay.message ?? "No se pudo iniciar el pago. Envía el pedido por WhatsApp y paga al retirar.")
        return
      }
      // En el celular se abre WhatsApp directo; si el navegador no lo deja, queda el botón.
      window.location.href = link
    })
  }

  return (
    <AppModal open onOpenChange={(o) => !o && onClose()} title={done ? "¡Pedido listo!" : "Tu pedido"} noAutoFocus>
      {done ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto size-12 text-primary" />
          <p className="text-sm text-muted-foreground">
            Pedido n.º <span className="font-semibold text-foreground">{done.code}</span>. Para confirmarlo, envía el mensaje a {businessName} por WhatsApp.
          </p>
          <Button asChild size="lg" className="h-12 w-full bg-[#25D366] text-[#06301a] hover:bg-[#1fb757]">
            <a href={done.link} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="size-5" />
              Enviar por WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href={orderTrackPath(done.track)}>
              <PackageSearch />
              Ver en qué va mi pedido
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">El enlace también va en tu mensaje de WhatsApp, para revisarlo cuando quieras.</p>
          <Button variant="ghost" onClick={onClose}>
            Seguir mirando
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <CartLines lines={lines} money={money} onChange={onChange} />
          <ul className="space-y-2 border-y py-3 text-sm">
            {/* Si las promociones cambiaron, se muestran las que valen ahora (las calculó el servidor). */}
            {(changed ? changed.promos : promos).map((p) => (
              <li key={p.name} className="flex justify-between gap-3 font-medium text-success">
                <span>{p.name}</span>
                <span className="tabular shrink-0">−{money(p.amount)}</span>
              </li>
            ))}
            {(changed ? changed.coupon?.amount : couponOff) ? (
              <li className="flex justify-between gap-3 font-medium text-success">
                <span>Cupón {changed ? changed.coupon?.code : coupon?.code}</span>
                <span className="tabular shrink-0">−{money(changed ? (changed.coupon?.amount ?? 0) : couponOff)}</span>
              </li>
            ) : null}
            {delivery && !table ? (
              <li className="flex justify-between gap-3">
                <span>Despacho{zone ? ` a ${zone.name}` : ""}</span>
                <span className="tabular shrink-0">{zone ? ((changed ? changed.fee : fee) ? money(changed ? changed.fee : fee) : "Gratis") : config.zones.length ? "Elige tu zona" : "Lo confirma el negocio"}</span>
              </li>
            ) : null}
            <li className="flex items-baseline justify-between">
              <span className="text-base font-semibold">Total</span>
              <span className="tabular text-2xl font-bold tracking-tight">
                {money(changed ? changed.total : final)}
                {(changed ? changed.total : final) < gross + fee ? <span className="ml-2 text-sm font-normal text-muted-foreground line-through">{money(gross + fee)}</span> : null}
              </span>
            </li>
          </ul>
          {hints.length ? (
            <div className="space-y-0.5 border-l-4 border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-2 text-sm">
              {hints.map((h) => (
                <p key={h.id}>{h.text}</p>
              ))}
            </div>
          ) : null}
          {changed ? (
            <div className="space-y-1.5 border-l-4 border-warning bg-amber-50 p-3 text-sm" role="alert">
              <p className="font-semibold">El total cambió mientras mirabas</p>
              {promos
                .filter((p) => !changed.promos.some((c) => c.name === p.name))
                .map((p) => (
                  <p key={p.name}>
                    <span className="line-through">{p.name}</span> ya no está vigente.
                  </p>
                ))}
              {changed.promos
                .filter((c) => !promos.some((p) => p.name === c.name))
                .map((c) => (
                  <p key={c.name}>
                    Se aplicó {c.name}: −{money(c.amount)}
                  </p>
                ))}
              <p className="text-base">
                Tu total ahora es <strong className="tabular">{money(changed.total)}</strong>
                {changed.total !== final ? <span className="ml-1.5 text-xs line-through opacity-70">{money(final)}</span> : null}
              </p>
              <p className="text-xs">Si te parece bien, envía el pedido de nuevo.</p>
            </div>
          ) : null}
          {coupons ? (
            <div className="space-y-1">
              <div className="flex gap-2">
                <Input
                  value={couponText}
                  onChange={(e) => setCouponText(e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 20))}
                  placeholder="¿Tienes un cupón?"
                  className="h-10 font-mono uppercase"
                  aria-label="Código del cupón"
                />
                <Button type="button" variant="outline" className="h-10" onClick={() => void applyCoupon()} disabled={checking || !couponText.trim()}>
                  {checking ? <Loader2 className="animate-spin" /> : null}
                  Aplicar
                </Button>
              </div>
              {couponMsg ? <p className="text-xs text-destructive">{couponMsg}</p> : couponOff ? <p className="text-xs text-success">¡Cupón aplicado!</p> : null}
            </div>
          ) : null}
          {table ? (
            <p className="border-l-4 border-[var(--brand)] bg-[var(--brand-soft)] px-4 py-3 text-sm font-medium">Tu pedido es para {table}: te lo llevamos a la mesa.</p>
          ) : config.pickup && config.delivery ? (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">¿Cómo lo quieres recibir?</legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Entrega">
                {[
                  { v: false, label: "Retiro en el local", sub: config.address || "Pasas a buscarlo", Icon: Store },
                  { v: true, label: "Despacho", sub: "Te lo llevamos", Icon: Truck },
                ].map((o) => (
                  <button
                    key={o.label}
                    type="button"
                    role="radio"
                    aria-checked={delivery === o.v}
                    onClick={() => setDelivery(o.v)}
                    className={cn(
                      "flex flex-col items-start gap-1.5 rounded-md border-2 p-3 text-left transition-colors",
                      delivery === o.v ? "border-primary bg-primary/[0.07]" : "border-foreground/10 hover:border-foreground/20",
                    )}
                  >
                    <o.Icon className={cn("size-5", delivery === o.v ? "text-primary" : "text-muted-foreground")} />
                    <span className="text-sm leading-tight font-semibold">{o.label}</span>
                    <span className="text-xs text-muted-foreground">{o.sub}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-sm font-semibold">{delivery ? "Te lo llevamos" : `Lo retiras en el local${config.address ? `: ${config.address}` : ""}`}</p>
          )}
          {delivery && !table ? (
            <div className="space-y-3">
              {config.zones.length ? (
                <div className="space-y-1.5">
                  <label htmlFor="store-zone" className="text-sm font-medium">
                    Zona del despacho
                  </label>
                  <select id="store-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} required className="h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm">
                    <option value="">Elige tu zona</option>
                    {config.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}: {zoneFee(z, total - couponOff) ? money(z.fee) : "gratis"}
                      </option>
                    ))}
                  </select>
                  {zone && zone.freeFrom !== null && fee ? <p className="text-sm text-muted-foreground">Con {money(zone.freeFrom - (total - couponOff))} más, el despacho te sale gratis.</p> : null}
                </div>
              ) : null}
              <div className="space-y-1.5">
                <label htmlFor="store-address" className="text-sm font-medium">
                  Dirección
                </label>
                <Input id="store-address" value={address} onChange={(e) => setAddress(e.target.value)} required minLength={5} maxLength={160} autoComplete="street-address" placeholder="Calle, número, depto y comuna" className="h-11" />
              </div>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label htmlFor="store-note" className="text-sm font-medium">
              Comentarios <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <Textarea id="store-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder={table ? "Ej.: sin cebolla, la bebida bien fría" : delivery ? "Ej.: tocar el timbre 2" : "Ej.: paso a las 18:00"} />
          </div>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">Tus datos</legend>
            <div className="space-y-1.5">
              <label htmlFor="store-name" className="text-sm font-medium">
                Nombre
              </label>
              <Input id="store-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" className="h-11" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="store-phone" className="text-sm font-medium">
                  Teléfono <span className="font-normal text-muted-foreground">(opcional)</span>
                </label>
                <Input id="store-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} inputMode="tel" autoComplete="tel" className="h-11" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="store-email" className="text-sm font-medium">
                  Correo <span className="font-normal text-muted-foreground">(opcional)</span>
                </label>
                <Input id="store-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="email" inputMode="email" className="h-11" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Con tu correo te enviamos la confirmación y el enlace para ver en qué va tu pedido.</p>
          </fieldset>
          {paying ? (
            <p className="flex gap-2.5 border-l-4 border-[var(--brand)] bg-[var(--brand-soft)] px-3.5 py-3 text-sm text-pretty">
              <CreditCard className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                {businessName} cobra {payRule === "DELIVERY" ? "los despachos" : "los pedidos"} al pedir. Pagas ahora con tarjeta o Mercado Pago.
              </span>
            </p>
          ) : null}
          {missing && !error ? (
            <p className="text-sm font-medium text-warning">
              Te faltan {money(missing)} para la compra mínima{zone ? ` de ${zone.name}` : ""}.
            </p>
          ) : null}
          {closed ? <p className="text-sm font-medium text-warning">{closed}. Puedes dejar tu pedido y lo preparan al abrir.</p> : null}
          {/* Campo trampa para robots (las personas no lo ven). */}
          <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          {error ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {paying ? (
            <Button type="submit" size="lg" className="h-13 w-full rounded-md bg-[var(--brand)] text-base font-semibold text-[var(--brand-foreground)] hover:bg-[var(--brand)] hover:opacity-90" disabled={pending || !lines.length}>
              {pending ? <Loader2 className="animate-spin" /> : <CreditCard className="size-5" />}
              Pagar {money(changed ? changed.total : final)}
            </Button>
          ) : (
            <Button type="submit" size="lg" className="h-13 w-full rounded-md bg-[#25D366] text-base font-semibold text-[#06301a] hover:bg-[#1fb757]" disabled={pending || !lines.length}>
              {pending ? <Loader2 className="animate-spin" /> : <WhatsAppIcon className="size-5" />}
              Enviar pedido por WhatsApp
            </Button>
          )}
          <p className="text-center text-xs text-muted-foreground">
            {paying ? "Pagas de forma segura en Mercado Pago y el negocio recibe tu pedido pagado." : "El negocio confirma el pedido, el pago y la entrega por WhatsApp."}
          </p>
        </form>
      )}
    </AppModal>
  )
}
