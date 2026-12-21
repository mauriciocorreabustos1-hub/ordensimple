"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, Copy, ExternalLink, ImagePlus, Loader2, Monitor, Plus, Smartphone, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { ChoiceChips } from "@/components/admin/choice-chips"
import { Field } from "@/components/app/field"
import { MoneyInput } from "@/components/app/money-input"
import { ProductPicker, type PickProduct } from "@/components/app/product-picker"
import { ColorField } from "@/components/links/editor/fields"
import { QrSection } from "@/components/links/editor/share-panel"
import { STORE_FONT_FAMILY } from "@/components/store/store-fonts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { WEEKDAYS } from "@/lib/booking"
import { IMAGE_ACCEPT, isImageFile, shrinkImage } from "@/lib/image-shrink"
import { storePath, storeShareText, storeSlugFrom } from "@/lib/store"
import { STORE_FONTS, STORE_SECTIONS, type StoreConfig, type StoreZone } from "@/lib/store-config"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"
import { updateStoreSettings, uploadStoreBanner } from "@/server/actions/store"

const COLORS = ["#0f5c45", "#1d3f8f", "#7a1f2b", "#c2410c", "#e0a100", "#b0305f", "#5b3a8c", "#5c3d2e", "#1f1f1f"]
const PANELS = [
  { id: "marca", label: "Marca" },
  { id: "secciones", label: "Secciones" },
  { id: "entrega", label: "Entrega" },
  { id: "negocio", label: "Horario y contacto" },
  { id: "reservas", label: "Reservas" },
  { id: "publicar", label: "Publicar" },
] as const
type Panel = (typeof PANELS)[number]["id"]

type Draft = { slug: string; whatsapp: string; title: string; message: string; config: StoreConfig }

export type StoreEditorProps = {
  businessName: string
  currency: string
  appUrl: string
  enabled: boolean
  slug: string | null
  whatsapp: string | null
  title: string | null
  message: string | null
  config: StoreConfig
  logoUrl: string | null
  products: PickProduct[]
  /** Equipo que puede recibir reservas; vacío si el negocio no tiene servicios. */
  staff: { id: string; name: string }[]
  hasServices: boolean
  /** Si se pueden subir fotos. */
  photos: boolean
  /** Por qué no puede publicar (plan), o null. */
  locked: string | null
  disabled: boolean
}

/** Editor de la tienda: a la izquierda se cambia, a la derecha se ve al instante la tienda de verdad. */
export function StoreEditor(props: StoreEditorProps) {
  const router = useRouter()
  const first: Draft = { slug: props.slug ?? storeSlugFrom(props.businessName), whatsapp: props.whatsapp ?? "", title: props.title ?? "", message: props.message ?? "", config: props.config }
  const [draft, setDraft] = React.useState(first)
  const [saved, setSaved] = React.useState(() => JSON.stringify(first))
  const [enabled, setEnabled] = React.useState(props.enabled)
  const [liveSlug, setLiveSlug] = React.useState(props.slug)
  const [panel, setPanel] = React.useState<Panel>("marca")
  const [device, setDevice] = React.useState<"mobile" | "desktop">("mobile")
  const [watching, setWatching] = React.useState(false)
  const [pending, startTransition] = React.useTransition()
  const dirty = JSON.stringify(draft) !== saved
  const { config } = draft
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const setConfig = (patch: Partial<StoreConfig>) => setDraft((d) => ({ ...d, config: { ...d.config, ...patch } }))
  const off = props.disabled

  React.useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  function save(next = enabled) {
    startTransition(async () => {
      const sent = JSON.stringify(draft)
      const r = await updateStoreSettings({ enabled: next, ...draft })
      if (!r.ok) {
        const detail = Object.values(r.fieldErrors ?? {}).flat()[0]
        return void toast.error(detail ?? r.message)
      }
      setSaved(sent)
      setEnabled(next)
      setLiveSlug(draft.slug)
      toast.success(r.message)
      router.refresh()
    })
  }

  const ready = Boolean(draft.slug && draft.whatsapp.replace(/\D/g, "").length >= 8)
  const url = `${props.appUrl}${storePath(liveSlug ?? draft.slug)}`

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className={cn("min-w-0", watching && "max-xl:hidden")}>
        {props.locked ? <p className="mb-4 rounded-lg border bg-muted/50 p-3 text-sm">{props.locked}</p> : null}
        <div className="overflow-x-auto [scrollbar-width:none] max-lg:-mx-4 max-lg:px-4">
          <div className="flex min-w-max gap-5 border-b" role="tablist" aria-label="Qué quieres cambiar">
            {PANELS.filter((p) => p.id !== "reservas" || props.hasServices).map((p) => (
              <button key={p.id} type="button" role="tab" aria-selected={panel === p.id} onClick={() => setPanel(p.id)} className={cn("-mb-px border-b-2 py-2.5 text-sm", panel === p.id ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <fieldset disabled={off || pending} className="space-y-7 py-6">
          {panel === "marca" ? (
            <>
              <BannerField value={config.banner} onChange={(banner) => setConfig({ banner })} enabled={props.photos} />
              <div className="space-y-3">
                <p className="text-sm font-medium">Color de tu marca</p>
                <div className="flex flex-wrap items-center gap-2">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => setConfig({ color: c })} aria-label={`Color ${c}`} aria-pressed={config.color === c} style={{ background: c }} className={cn("size-9 rounded-full ring-offset-2 ring-offset-background", config.color === c && "ring-2 ring-foreground")} />
                  ))}
                </div>
                <div className="max-w-44">
                  <ColorField label="Otro color" value={config.color} onChange={(color) => setConfig({ color })} />
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-medium">Letra de los títulos</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {STORE_FONTS.map((f) => (
                    <button key={f.id} type="button" onClick={() => setConfig({ font: f.id })} aria-pressed={config.font === f.id} className={cn("rounded-lg border p-3 text-left", config.font === f.id ? "border-primary ring-1 ring-primary" : "hover:bg-muted")}>
                      <span className="block truncate text-2xl leading-tight" style={{ fontFamily: STORE_FONT_FAMILY[f.id] }}>
                        {props.businessName}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {f.label}. {f.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Frase de portada" htmlFor="tienda-frase" optional hint="El texto grande de arriba. Vacío: se ve el nombre de tu negocio en grande.">
                <Input id="tienda-frase" value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={60} placeholder="Ej.: Pan calentito a tu puerta" />
              </Field>
              <Field label="Mensaje corto" htmlFor="tienda-mensaje" optional>
                <Input id="tienda-mensaje" value={draft.message} onChange={(e) => set({ message: e.target.value })} maxLength={200} placeholder="Ej.: Horneamos dos veces al día en Maipú" />
              </Field>
              <p className="text-sm text-muted-foreground">Tu logo se cambia en Configuración, sección Tu negocio.</p>
            </>
          ) : null}

          {panel === "secciones" ? (
            <>
              <SectionsField value={config.sections} onChange={(sections) => setConfig({ sections })} />
              <div className="space-y-2">
                <p className="text-sm font-medium">Productos destacados</p>
                <p className="text-sm text-muted-foreground">Hasta 12. Si uno se queda sin stock, no se muestra.</p>
                <ul className="divide-y rounded-lg border empty:hidden">
                  {config.featured.map((id) => (
                    <li key={id} className="flex items-center justify-between gap-2 py-1.5 pr-1.5 pl-3 text-sm">
                      <span className="min-w-0 truncate">{props.products.find((p) => p.id === id)?.name ?? "Producto que ya no existe"}</span>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Quitar de destacados" onClick={() => setConfig({ featured: config.featured.filter((x) => x !== id) })}>
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
                {config.featured.length < 12 ? <ProductPicker key={config.featured.length} products={props.products} value="" onPick={(p) => p && setConfig({ featured: [...config.featured, p.id] })} label="Agregar un destacado" exclude={config.featured} /> : null}
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Cómo se ven los productos</p>
                <ChoiceChips
                  value={config.layout}
                  onChange={(layout) => setConfig({ layout })}
                  options={[
                    { value: "auto", label: "Automático" },
                    { value: "fotos", label: "Con foto grande" },
                    { value: "carta", label: "Como carta" },
                  ]}
                />
                <p className="text-sm text-muted-foreground">Automático usa fotos si la mitad de tus productos tiene.</p>
              </div>
              {props.hasServices ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Con qué se abre tu tienda</p>
                  <ChoiceChips
                    value={config.home === "auto" ? "reservas" : config.home}
                    onChange={(home) => setConfig({ home })}
                    options={[
                      { value: "reservas", label: "Reservar hora" },
                      { value: "productos", label: "Productos" },
                    ]}
                  />
                  <p className="text-sm text-muted-foreground">Las dos partes siempre están disponibles, si tienes productos y servicios.</p>
                </div>
              ) : null}
            </>
          ) : null}

          {panel === "entrega" ? <DeliveryPanel config={config} setConfig={setConfig} currency={props.currency} /> : null}

          {panel === "negocio" ? (
            <>
              <HoursField value={config.hours} onChange={(hours) => setConfig({ hours })} />
              {config.hours ? <Toggle label="Recibir pedidos cuando está cerrado" hint="Se avisa al cliente que lo preparas al abrir. Si lo apagas, no se puede pedir fuera de horario." checked={config.ordersWhenClosed} onChange={(ordersWhenClosed) => setConfig({ ordersWhenClosed })} /> : null}
              <Field label="WhatsApp donde te llegan los pedidos" htmlFor="tienda-whatsapp" hint="Con código de país, por ejemplo +56 9 1234 5678">
                <Input id="tienda-whatsapp" value={draft.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} inputMode="tel" />
              </Field>
              <Field label="Dirección del local" htmlFor="tienda-direccion" optional>
                <Input id="tienda-direccion" value={config.address} onChange={(e) => setConfig({ address: e.target.value })} maxLength={140} placeholder="Calle, número y comuna" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Teléfono" htmlFor="tienda-telefono" optional>
                  <Input id="tienda-telefono" value={config.phone} onChange={(e) => setConfig({ phone: e.target.value })} maxLength={20} inputMode="tel" />
                </Field>
                <Field label="Instagram" htmlFor="tienda-instagram" optional>
                  <Input id="tienda-instagram" value={config.instagram} onChange={(e) => setConfig({ instagram: e.target.value })} maxLength={60} placeholder="tunegocio" />
                </Field>
              </div>
              <Field label="Sobre el negocio" htmlFor="tienda-sobre" optional hint={`${config.about.length} de 800`}>
                <Textarea id="tienda-sobre" value={config.about} onChange={(e) => setConfig({ about: e.target.value })} maxLength={800} rows={4} placeholder="Quiénes son, qué hacen y hace cuánto." />
              </Field>
            </>
          ) : null}

          {panel === "reservas" ? (
            <>
              <p className="text-sm text-muted-foreground">El horario para reservar y cada cuánto se ofrecen horas están en Configuración, sección Tienda online.</p>
              <Toggle label="Confirmar las reservas al instante" hint="Si lo apagas, cada reserva queda por confirmar en tu Agenda." checked={config.bookingAutoConfirm} onChange={(bookingAutoConfirm) => setConfig({ bookingAutoConfirm })} />
              <Toggle label="Tu cliente puede cambiar o cancelar su hora" hint="Desde el enlace que recibe al reservar. Te llega un aviso y la hora queda libre." checked={config.bookingChanges} onChange={(bookingChanges) => setConfig({ bookingChanges })} />
              {config.bookingChanges ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Hasta cuánto antes</p>
                  <ChoiceChips
                    value={config.bookingChangeHours}
                    onChange={(bookingChangeHours) => setConfig({ bookingChangeHours })}
                    options={[
                      { value: 0, label: "Hasta la hora" },
                      { value: 2, label: "2 horas" },
                      { value: 12, label: "12 horas" },
                      { value: 24, label: "1 día" },
                      { value: 48, label: "2 días" },
                    ]}
                  />
                </div>
              ) : null}
              {props.staff.length > 1 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Quiénes reciben reservas</p>
                  <ul className="divide-y rounded-lg border">
                    {props.staff.map((s) => {
                      const on = !config.bookingStaff.length || config.bookingStaff.includes(s.id)
                      return (
                        <li key={s.id}>
                          <label className="flex items-center gap-3 px-3 py-2.5 text-sm">
                            <input
                              type="checkbox"
                              className="size-4 accent-[var(--primary)]"
                              checked={on}
                              onChange={(e) => {
                                const now = config.bookingStaff.length ? config.bookingStaff : props.staff.map((x) => x.id)
                                const next = e.target.checked ? [...now, s.id] : now.filter((x) => x !== s.id)
                                if (!next.length) return void toast.error("Deja al menos a una persona.")
                                setConfig({ bookingStaff: next.length === props.staff.length ? [] : next })
                              }}
                            />
                            {s.name}
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}

          {panel === "publicar" ? (
            <>
              <Field label="Dirección de tu tienda" htmlFor="tienda-slug" hint={`${props.appUrl.replace(/^https?:\/\//, "")}/tienda/${draft.slug || "…"}`}>
                <Input id="tienda-slug" value={draft.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) })} />
              </Field>
              <Toggle label={enabled ? "Tu tienda está publicada" : "Publicar mi tienda"} hint={ready ? "Se muestran tus productos activos con precio y con stock." : "Primero escribe tu WhatsApp en Horario y contacto."} checked={enabled} disabled={!ready || Boolean(props.locked)} onChange={(v) => save(v)} />
              <Toggle label="Aparecer en Google y otros buscadores" hint="Necesitas al menos 3 productos a la venta, o servicios para reservar." checked={config.indexable} onChange={(indexable) => setConfig({ indexable })} />
              {enabled && liveSlug ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Enlace copiado"), () => toast.error("No se pudo copiar"))}>
                      <Copy />
                      Copiar enlace
                    </Button>
                    <Button type="button" variant="outline" asChild>
                      <a href={whatsappLink(null, storeShareText(props.businessName, url))} target="_blank" rel="noopener noreferrer">
                        Compartir por WhatsApp
                      </a>
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">Para compartir un solo producto, ábrelo en tu tienda y toca el botón de compartir.</p>
                  <QrSection url={`${url}?src=qr`} logoSrc={props.logoUrl} slug={`tienda-${liveSlug}`} hint="Imprímelo para el mostrador, la vitrina o tus bolsas. Si cambias la dirección de tu tienda, sigue funcionando." />
                </>
              ) : null}
            </>
          ) : null}
        </fieldset>

        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-2 border-t bg-background py-3 lg:bottom-0">
          <Button onClick={() => save()} disabled={off || pending || !dirty || !ready || Boolean(props.locked)}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Guardar cambios
          </Button>
          <Button type="button" variant="outline" className="xl:hidden" onClick={() => setWatching(true)}>
            Vista previa
          </Button>
          {enabled && liveSlug ? (
            <Button variant="ghost" asChild>
              <a href={storePath(liveSlug)} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Ver tienda
              </a>
            </Button>
          ) : null}
          <span className="text-sm text-muted-foreground">{!ready ? "Falta tu WhatsApp, en Horario y contacto" : dirty ? "Tienes cambios sin guardar" : ""}</span>
        </div>
      </div>

      <div className={cn("min-w-0 xl:sticky xl:top-6 xl:self-start", !watching && "max-xl:hidden")}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Tamaño de la vista previa">
            {(
              [
                ["mobile", "Celular", Smartphone],
                ["desktop", "Computador", Monitor],
              ] as const
            ).map(([id, label, Icon]) => (
              <button key={id} type="button" role="radio" aria-checked={device === id} onClick={() => setDevice(id)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", device === id ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}>
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
          <Button type="button" variant="outline" className="xl:hidden" onClick={() => setWatching(false)}>
            Volver a editar
          </Button>
        </div>
        <Preview device={device} config={config} title={draft.title} message={draft.message} visible={watching} />
      </div>
    </div>
  )
}

/** La tienda de verdad dentro de un marco, con los cambios que todavía no se guardan. */
function Preview({ device, config, title, message, visible }: { device: "mobile" | "desktop"; config: StoreConfig; title: string; message: string; visible: boolean }) {
  const frame = React.useRef<HTMLIFrameElement>(null)
  const box = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(0)
  const [ready, setReady] = React.useState(0)
  React.useEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(() => setWidth(el.clientWidth))
    watch.observe(el)
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === "vista-lista") setReady((n) => n + 1)
    }
    window.addEventListener("message", onMessage)
    return () => {
      watch.disconnect()
      window.removeEventListener("message", onMessage)
    }
  }, [visible])
  React.useEffect(() => {
    // Siempre se envía: si la vista cargó antes que el editor, su aviso de que está lista ya pasó.
    frame.current?.contentWindow?.postMessage({ type: "vista-tienda", config, title: title.trim() || null, message: message.trim() || null }, window.location.origin)
  }, [ready, config, title, message])

  const natural = device === "mobile" ? 390 : 1280
  const scale = width ? Math.min(1, width / natural) : 1
  const height = 720
  return (
    <div ref={box} className="flex justify-center">
      <div className="overflow-hidden rounded-xl border-4 border-foreground/80 bg-white" style={{ width: natural * scale, height }}>
        <iframe ref={frame} src="/vista-tienda" title="Vista previa de tu tienda" style={{ width: natural, height: height / scale, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
    </div>
  )
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id}>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span> : null}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  )
}

function BannerField({ value, onChange, enabled }: { value: string | null; onChange: (v: string | null) => void; enabled: boolean }) {
  const input = React.useRef<HTMLInputElement>(null)
  const [pending, startTransition] = React.useTransition()
  function pick(file: File | undefined) {
    if (!file) return
    if (!isImageFile(file)) return void toast.error("Elige una imagen (foto, PNG, JPG o HEIC).")
    startTransition(async () => {
      try {
        const r = await uploadStoreBanner(await shrinkImage(file, 1600, false, "webp", 900 * 1024))
        if (r.ok && r.data) onChange(r.data.url)
        else toast.error(r.message)
      } catch {
        toast.error("No pudimos leer esa imagen. Prueba con otra.")
      }
      if (input.current) input.current.value = ""
    })
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Foto de portada</p>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Portada actual" className="aspect-[5/2] w-full rounded-lg object-cover" />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={!enabled || pending}>
          {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {value ? "Cambiar foto" : "Subir foto"}
        </Button>
        {value ? (
          <Button type="button" variant="ghost" onClick={() => onChange(null)}>
            Quitar
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{enabled ? "Horizontal: tu local, tus productos o tu trabajo. Sin foto se usa tu color." : "Las fotos todavía no están activadas."}</p>
      <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  )
}

function SectionsField({ value, onChange }: { value: StoreConfig["sections"]; onChange: (v: StoreConfig["sections"]) => void }) {
  const move = (i: number, by: number) => {
    const next = [...value]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    onChange(next)
  }
  // "Sobre el negocio" va siempre al final: no se mueve.
  const list = [...value.filter((s) => s.id !== "nosotros"), ...value.filter((s) => s.id === "nosotros")]
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Qué muestra tu tienda y en qué orden</p>
      <p className="text-sm text-muted-foreground">Una sección sin nada que mostrar no aparece.</p>
      <ol className="divide-y rounded-lg border">
        {list.map((s, i) => {
          const info = STORE_SECTIONS.find((x) => x.id === s.id)!
          const fixed = s.id === "nosotros"
          return (
            <li key={s.id} className="flex items-center gap-2 py-2 pr-3 pl-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{info.label}</span>
                <span className="block text-xs text-muted-foreground">{info.hint}</span>
              </span>
              {fixed ? null : (
                <>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Subir ${info.label}`} disabled={i === 0} onClick={() => move(value.indexOf(s), -1)}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Bajar ${info.label}`} disabled={i >= list.length - 2} onClick={() => move(value.indexOf(s), 1)}>
                    <ArrowDown />
                  </Button>
                </>
              )}
              <Switch checked={s.on} disabled={s.id === "catalogo"} onCheckedChange={(on) => onChange(value.map((x) => (x.id === s.id ? { ...x, on } : x)))} aria-label={`Mostrar ${info.label}`} />
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const zoneId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join("")

function DeliveryPanel({ config, setConfig, currency }: { config: StoreConfig; setConfig: (p: Partial<StoreConfig>) => void; currency: string }) {
  const setZone = (id: string, patch: Partial<StoreZone>) => setConfig({ zones: config.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) })
  const only = (patch: Partial<StoreConfig>) => {
    if (!(patch.pickup ?? config.pickup) && !(patch.delivery ?? config.delivery)) return void toast.error("Deja al menos una forma de entrega.")
    setConfig(patch)
  }
  return (
    <>
      <Toggle label="Retiro en el local" checked={config.pickup} onChange={(pickup) => only({ pickup })} />
      <Toggle label="Despacho a domicilio" checked={config.delivery} onChange={(delivery) => only({ delivery })} />
      {config.delivery ? (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium">Zonas de despacho</p>
            <p className="text-sm text-muted-foreground">{config.zones.length ? "El costo se suma solo al pedido." : "Sin zonas, el costo del despacho lo conversas por WhatsApp."}</p>
          </div>
          {config.zones.map((z) => (
            <div key={z.id} className="space-y-3 rounded-lg border p-3">
              <div className="flex items-end gap-2">
                <Field label="Zona" htmlFor={`zona-${z.id}`} className="flex-1">
                  <Input id={`zona-${z.id}`} value={z.name} onChange={(e) => setZone(z.id, { name: e.target.value })} maxLength={60} placeholder="Ej.: Maipú centro" />
                </Field>
                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${z.name || "zona"}`} onClick={() => setConfig({ zones: config.zones.filter((x) => x.id !== z.id) })}>
                  <Trash2 />
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="Costo">
                  <MoneyInput value={z.fee} onValueChange={(fee) => setZone(z.id, { fee })} currency={currency} aria-label={`Costo de ${z.name}`} />
                </Field>
                <Field label="Compra mínima">
                  <MoneyInput value={z.min} onValueChange={(min) => setZone(z.id, { min })} currency={currency} aria-label={`Compra mínima de ${z.name}`} />
                </Field>
                <Field label="Gratis desde" hint="Vacío: nunca">
                  <MoneyInput value={z.freeFrom ?? 0} onValueChange={(n) => setZone(z.id, { freeFrom: n || null })} currency={currency} aria-label={`Despacho gratis desde, en ${z.name}`} />
                </Field>
              </div>
            </div>
          ))}
          {config.zones.length < 40 ? (
            <Button type="button" variant="outline" onClick={() => setConfig({ zones: [...config.zones, { id: zoneId(), name: "", fee: 0, min: 0, freeFrom: null }] })}>
              <Plus />
              Agregar zona
            </Button>
          ) : null}
        </div>
      ) : null}
      <Field label="Compra mínima para cualquier pedido" optional hint="No se aplica a los pedidos desde una mesa.">
        <MoneyInput value={config.minOrder} onValueChange={(minOrder) => setConfig({ minOrder })} currency={currency} className="max-w-48" aria-label="Compra mínima" />
      </Field>
      <p className="text-sm text-muted-foreground">Las promociones y los cupones se crean en Promociones. El pago con tarjeta se activa en Cobros online.</p>
    </>
  )
}

function HoursField({ value, onChange }: { value: StoreConfig["hours"]; onChange: (v: StoreConfig["hours"]) => void }) {
  const base = { open: "09:00", close: "19:00" }
  const setDay = (i: number, day: { open: string; close: string } | null) => value && onChange(value.map((d, k) => (k === i ? day : d)))
  return (
    <div className="space-y-3">
      <Toggle label="Mostrar el horario del local" hint="Tus clientes ven si está abierto ahora y cuándo abre." checked={Boolean(value)} onChange={(on) => onChange(on ? [base, base, base, base, base, { open: "10:00", close: "14:00" }, null] : null)} />
      {value ? (
        <ul className="divide-y rounded-lg border">
          {WEEKDAYS.map((name, i) => {
            const h = value[i]
            return (
              <li key={name} className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <label className="flex w-28 items-center gap-2 text-sm">
                  <input type="checkbox" checked={Boolean(h)} onChange={(e) => setDay(i, e.target.checked ? base : null)} className="size-4 accent-[var(--primary)]" />
                  {name}
                </label>
                {h ? (
                  <span className="flex items-center gap-2 text-sm">
                    <Input type="time" value={h.open} onChange={(e) => e.target.value && setDay(i, { ...h, open: e.target.value })} className="h-9 w-28" aria-label={`${name}: abre`} />a
                    <Input type="time" value={h.close} onChange={(e) => e.target.value && setDay(i, { ...h, close: e.target.value })} className="h-9 w-28" aria-label={`${name}: cierra`} />
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">Cerrado</span>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}
      {value?.some((h) => h && h.close < h.open) ? <p className="text-sm text-muted-foreground">Si cierra pasada la medianoche está bien: por ejemplo, 19:00 a 02:00.</p> : null}
    </div>
  )
}
