import { z } from "zod"

/**
 * Agregados de un producto: lo que el cliente elige al pedir ("Sin cebolla", "Extra queso", "Pan integral").
 * Van en grupos: cada grupo dice cuántas opciones se pueden (o se deben) elegir, y cada opción su precio extra.
 * Se guardan en el producto; el precio final siempre lo calcula el servidor con lo guardado.
 */
export type Addon = { id: string; name: string; price: number }
export type AddonGroup = { id: string; name: string; min: number; max: number; options: Addon[] }

const id = z.string().regex(/^[a-z0-9]{4,12}$/)
const name = z.string().trim().min(1, "Escribe el nombre").max(40, "Máximo 40 caracteres")

export const addonGroupsSchema = z
  .array(
    z
      .object({
        id,
        name,
        min: z.number().int().min(0).max(20),
        max: z.number().int().min(1).max(20),
        options: z
          .array(z.object({ id, name, price: z.number().int().min(0, "El precio no puede ser negativo").max(10_000_000) }))
          .min(1, "Cada grupo necesita al menos una opción")
          .max(20, "Máximo 20 opciones por grupo"),
      })
      .refine((g) => g.min <= g.max, { message: "El mínimo no puede ser mayor que el máximo", path: ["min"] })
      .refine((g) => g.min <= g.options.length, { message: "Pides elegir más opciones de las que hay", path: ["min"] }),
  )
  .max(8, "Máximo 8 grupos por producto")
  .refine((groups) => new Set(groups.flatMap((g) => [g.id, ...g.options.map((o) => o.id)])).size === groups.reduce((s, g) => s + 1 + g.options.length, 0), "Hay opciones repetidas")

/** Lo guardado en el producto, o nada si está dañado. */
export function readAddons(json: unknown): AddonGroup[] {
  const parsed = addonGroupsSchema.safeParse(json)
  return parsed.success ? parsed.data.map((g) => ({ ...g, max: Math.min(g.max, g.options.length) })) : []
}

/** Identificador corto para un grupo u opción nueva. */
export function addonId() {
  return Math.random().toString(36).slice(2, 10).padEnd(6, "0")
}

/** Qué pide el grupo, en palabras: "Elige 1", "Hasta 3", "Elige de 1 a 2". */
export function addonRule(g: Pick<AddonGroup, "min" | "max">) {
  if (g.min === g.max) return `Elige ${g.min}`
  if (!g.min) return g.max === 1 ? "Opcional" : `Hasta ${g.max}`
  return `Elige de ${g.min} a ${g.max}`
}

export type AddonChoice = { ids: string[]; extra: number; label: string }

/**
 * Revisa lo elegido contra los grupos del producto: que cada opción exista, que no se repita y que cada grupo
 * tenga entre su mínimo y su máximo. Devuelve el precio extra (por unidad) y el texto para la boleta y la cocina.
 */
export function pickAddons(groups: AddonGroup[], chosen: readonly string[]): AddonChoice | { error: string } {
  const set = new Set(chosen)
  if (set.size !== chosen.length) return { error: "Hay una opción repetida." }
  const known = new Set(groups.flatMap((g) => g.options.map((o) => o.id)))
  if (chosen.some((c) => !known.has(c))) return { error: "Una de las opciones ya no está disponible. Vuelve a elegir." }
  const picked: Addon[] = []
  for (const g of groups) {
    const mine = g.options.filter((o) => set.has(o.id))
    if (mine.length < g.min) return { error: `En “${g.name}”: ${addonRule(g).toLowerCase()}.` }
    if (mine.length > g.max) return { error: `En “${g.name}”: puedes elegir hasta ${g.max}.` }
    picked.push(...mine)
  }
  return { ids: picked.map((o) => o.id), extra: picked.reduce((s, o) => s + o.price, 0), label: picked.map((o) => o.name).join(", ") }
}

/** "Hamburguesa (Extra queso, Sin cebolla)": así queda en la boleta, la comanda y el mensaje de WhatsApp. */
export const withAddons = (productName: string, label: string) => (label ? `${productName} (${label})` : productName)

/** En el carro: el mismo producto con distintos agregados va en líneas distintas. */
export const cartKey = (productId: string, ids: readonly string[] = []) => (ids.length ? `${productId}~${ids.join(".")}` : productId)
export function readCartKey(key: string) {
  const [productId, rest] = key.split("~")
  return { productId, ids: rest ? rest.split(".") : [] }
}
