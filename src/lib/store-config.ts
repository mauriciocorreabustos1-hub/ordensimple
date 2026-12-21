import { z } from "zod"
import { zonedParts } from "@/lib/dates"
import { contrast, readableOn } from "@/lib/links"
import { WEEKDAYS } from "@/lib/booking"

// Todo lo que el negocio elige de su tienda online: su marca, qué secciones muestra, su horario, cómo entrega y las
// reglas de sus reservas. Se guarda como un solo dato en Business.storeConfig; lo que falte usa el valor de siempre.

export const STORE_FONTS = [
  { id: "moderna", label: "Moderna", hint: "Limpia, sirve para todo" },
  { id: "clasica", label: "Clásica", hint: "Con remates: panaderías, cafés, vinos" },
  { id: "amable", label: "Amable", hint: "Redonda: mascotas, niños, dulces" },
  { id: "letrero", label: "Letrero", hint: "Alta y angosta: almacenes, carnicerías" },
  { id: "elegante", label: "Elegante", hint: "Fina: belleza, joyas, consultas" },
] as const
export type StoreFont = (typeof STORE_FONTS)[number]["id"]

export const STORE_SECTIONS = [
  { id: "destacados", label: "Destacados", hint: "Los productos que tú elijas" },
  { id: "ofertas", label: "Ofertas", hint: "Lo que tiene una promoción vigente" },
  { id: "vendidos", label: "Lo más vendido", hint: "Según tus ventas de los últimos 90 días" },
  { id: "catalogo", label: "Todos los productos", hint: "Ordenados por categoría" },
  { id: "nosotros", label: "Sobre el negocio", hint: "Presentación, horario, dirección y contacto" },
] as const
export type StoreSectionId = (typeof STORE_SECTIONS)[number]["id"]

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const text = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`)
const money = z.number().int().min(0).max(10_000_000)

export const storeZoneSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{4,16}$/),
  name: text(60).min(2, "Escribe el nombre de la zona"),
  fee: money,
  /** Compra mínima para despachar a esta zona (0 = sin mínimo). */
  min: money,
  /** Desde cuánto el despacho sale gratis (null = nunca). */
  freeFrom: money.nullable(),
})
export type StoreZone = z.infer<typeof storeZoneSchema>

/** Cierre menor o igual a la apertura = cierra pasada la medianoche. */
const dayHours = z.object({ open: z.string().regex(HHMM), close: z.string().regex(HHMM) }).refine((d) => d.open !== d.close, "La hora de cierre debe ser distinta de la de apertura")

export const storeConfigSchema = z.object({
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Elige un color").default("#0f5c45"),
  font: z.enum(STORE_FONTS.map((f) => f.id) as [StoreFont, ...StoreFont[]]).default("moderna"),
  /** Foto de portada (en nuestro almacenamiento). */
  banner: z.string().max(400).nullable().default(null),
  /** Cómo se ven los productos: según si hay fotos, siempre con foto, o como carta. */
  layout: z.enum(["auto", "fotos", "carta"]).default("auto"),
  /** Con qué se abre la página si el negocio vende productos y también recibe reservas. */
  home: z.enum(["auto", "productos", "reservas"]).default("auto"),
  sections: z
    .array(z.object({ id: z.enum(STORE_SECTIONS.map((s) => s.id) as [StoreSectionId, ...StoreSectionId[]]), on: z.boolean() }))
    .max(10)
    .default(STORE_SECTIONS.map((s) => ({ id: s.id, on: true }))),
  featured: z.array(z.string().max(40)).max(12, "Máximo 12 destacados").default([]),
  about: text(800).default(""),
  address: text(140).default(""),
  phone: text(20).default(""),
  instagram: text(60)
    .transform((v) => v.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, ""))
    .refine((v) => /^[\w.]{0,30}$/.test(v), "Escribe solo tu usuario de Instagram")
    .default(""),
  /** Horario del local, lunes a domingo. Null = no se muestra. */
  hours: z.array(dayHours.nullable()).length(7).nullable().default(null),
  /** Recibir pedidos también cuando está cerrado (se preparan al abrir). */
  ordersWhenClosed: z.boolean().default(true),
  pickup: z.boolean().default(true),
  delivery: z.boolean().default(true),
  /** Sin zonas: el costo del despacho se conversa por WhatsApp. */
  zones: z.array(storeZoneSchema).max(40, "Máximo 40 zonas").default([]),
  minOrder: money.default(0),
  /** Que Google y otros buscadores muestren la tienda. */
  indexable: z.boolean().default(true),
  /** El cliente puede cancelar o cambiar su hora desde su enlace, hasta tantas horas antes. */
  bookingChanges: z.boolean().default(true),
  bookingChangeHours: z.number().int().min(0).max(168).default(12),
  /** La reserva queda confirmada al hacerla (si no, el negocio la confirma en su Agenda). */
  bookingAutoConfirm: z.boolean().default(false),
  /** Quiénes reciben reservas online. Vacío = todo el equipo. */
  bookingStaff: z.array(z.string().max(60)).max(60).default([]),
})
export type StoreConfig = z.output<typeof storeConfigSchema>
export type StoreConfigInput = z.input<typeof storeConfigSchema>

/** Lo guardado, revisado campo por campo: si uno viene mal, ese usa su valor de siempre y el resto se conserva. */
export function readStoreConfig(raw: unknown): StoreConfig {
  const whole = storeConfigSchema.safeParse(raw ?? {})
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const config = whole.success
    ? whole.data
    : (Object.fromEntries(
        Object.entries(storeConfigSchema.shape).map(([key, field]) => {
          const r = field.safeParse(src[key])
          return [key, r.success ? r.data : field.parse(undefined)]
        }),
      ) as StoreConfig)
  // Las secciones que se agreguen en el futuro aparecen al final; las repetidas se quitan.
  const seen = new Set<string>()
  const sections = config.sections.filter((s) => !seen.has(s.id) && seen.add(s.id))
  return { ...config, sections: [...sections, ...STORE_SECTIONS.filter((s) => !seen.has(s.id)).map((s) => ({ id: s.id, on: true }))] }
}

// ─── Colores ────────────────────────────────────────────────────────────────

const mix = (hex: string, toward: string, amount: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + parseInt(toward.slice(i, i + 2), 16) * amount).toString(16).padStart(2, "0")).join("")

/** El color de la marca, oscurecido lo justo para leerse como texto sobre blanco. */
export function storeInk(color: string) {
  let ink = color
  for (let i = 1; i <= 20 && contrast(ink, "#ffffff") < 4.8; i++) ink = mix(color, "#000000", i * 0.05)
  return ink
}

/**
 * Variables de color de la tienda: la marca del negocio sobre un fondo blanco neutro. Cambian las mismas variables que usa
 * todo el sitio, así los botones, campos y ventanas quedan con sus colores sin reescribirlos.
 */
export function storeVars(config: Pick<StoreConfig, "color">, fontFamily: string): Record<string, string> {
  const ink = storeInk(config.color)
  return {
    "--brand": config.color,
    "--brand-foreground": readableOn(config.color),
    "--brand-soft": mix(config.color, "#ffffff", 0.92),
    "--store-font": fontFamily,
    "--background": "#ffffff",
    "--foreground": "#171717",
    "--card": "#ffffff",
    "--card-foreground": "#171717",
    "--popover": "#ffffff",
    "--popover-foreground": "#171717",
    "--muted": "#f4f4f3",
    "--muted-foreground": "#5f5f5c",
    "--accent": mix(config.color, "#ffffff", 0.92),
    "--accent-foreground": ink,
    "--secondary": "#f4f4f3",
    "--secondary-foreground": "#171717",
    "--border": "#e3e3e0",
    "--input": "#d3d3cf",
    "--primary": ink,
    "--primary-foreground": "#ffffff",
    "--ring": ink,
    "--destructive": "#c62828",
    "--warning": "#9a5b00",
    "--success": "#1d7a46",
  }
}

export const storeCss = (vars: Record<string, string>) => `:root,.dark{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`

// ─── Horario ────────────────────────────────────────────────────────────────

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** ¿Está abierto ahora? y el texto para el cliente. Null si el negocio no puso horario. */
export function storeOpen(hours: StoreConfig["hours"], now: Date, timezone: string): { open: boolean; label: string } | null {
  if (!hours || !hours.some(Boolean)) return null
  const p = zonedParts(now, timezone)
  const today = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7
  const at = p.hour * 60 + p.minute
  const yesterday = hours[(today + 6) % 7]
  // Lo que abrió ayer y cierra pasada la medianoche.
  if (yesterday && yesterday.close <= yesterday.open && at < minutes(yesterday.close)) return { open: true, label: `Abierto hasta las ${yesterday.close}` }
  const h = hours[today]
  if (h && at >= minutes(h.open) && (h.close <= h.open || at < minutes(h.close))) return { open: true, label: `Abierto hasta las ${h.close}` }
  if (h && at < minutes(h.open)) return { open: false, label: `Cerrado. Abre hoy a las ${h.open}` }
  for (let i = 1; i <= 7; i++) {
    const next = hours[(today + i) % 7]
    if (next) return { open: false, label: `Cerrado. Abre ${i === 1 ? "mañana" : `el ${WEEKDAYS[(today + i) % 7].toLowerCase()}`} a las ${next.open}` }
  }
  return null
}

/** El horario agrupado para leerlo: "Lunes a viernes · 09:00 a 19:00". */
export function hoursLines(hours: StoreConfig["hours"]) {
  if (!hours) return []
  const out: { days: string; time: string }[] = []
  for (let i = 0; i < 7; ) {
    const key = JSON.stringify(hours[i])
    let j = i
    while (j < 6 && JSON.stringify(hours[j + 1]) === key) j++
    const h = hours[i]
    out.push({ days: i === j ? WEEKDAYS[i] : `${WEEKDAYS[i]} ${j === i + 1 ? "y" : "a"} ${WEEKDAYS[j].toLowerCase()}`, time: h ? `${h.open} a ${h.close}` : "Cerrado" })
    i = j + 1
  }
  return out
}

// ─── Entrega ────────────────────────────────────────────────────────────────

/** Costo del despacho para una compra (ya con descuentos). */
export const zoneFee = (zone: StoreZone, amount: number) => (zone.freeFrom !== null && amount >= zone.freeFrom ? 0 : zone.fee)

/** Compra mínima que se le pide a este pedido. */
export const minimumFor = (config: Pick<StoreConfig, "minOrder">, zone: StoreZone | null) => Math.max(config.minOrder, zone?.min ?? 0)

/** Por qué no se puede pedir así, o null. Lo usan la página (para avisar) y el servidor (que es el que vale). */
export function deliveryProblem(config: StoreConfig, o: { delivery: boolean; zoneId?: string | null; table: boolean }): string | null {
  if (o.table) return null
  if (o.delivery && !config.delivery) return "Este negocio no hace despachos por ahora."
  if (!o.delivery && !config.pickup) return "Este negocio solo hace despachos por ahora."
  if (o.delivery && config.zones.length && !config.zones.some((z) => z.id === o.zoneId)) return "Elige la zona del despacho."
  return null
}
