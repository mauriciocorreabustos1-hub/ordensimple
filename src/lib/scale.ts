import { z } from "zod"
import { codeKey } from "@/lib/barcodes"
import { allowsDecimals, saleUnitOf } from "@/lib/units"

/**
 * Etiquetas de balanza (peso variable): un EAN-13 que la balanza imprime con el código del producto y el peso o el precio.
 * Ejemplo con prefijo 2, código de 5 dígitos y peso: 2 01234 00350 C → producto 01234, 0,350 kg.
 * Cada marca de balanza lo arma un poco distinto, por eso se configura en el negocio.
 */
export const scaleConfigSchema = z.object({
  /** Con qué empiezan las etiquetas: casi siempre 2 (o 20 a 29). */
  prefix: z.string().regex(/^2\d?$/, "El prefijo es 2 o un número de 20 a 29"),
  /** Largo del código del producto en la etiqueta (el PLU de la balanza). */
  codeLength: z.number().int().min(4).max(6),
  /** Qué viene después del código: el peso en gramos o el precio total. */
  value: z.enum(["weight", "price"]),
})
export type ScaleConfig = z.infer<typeof scaleConfigSchema>

export function readScaleConfig(raw: unknown): ScaleConfig | null {
  const r = scaleConfigSchema.safeParse(raw)
  return r.success && 12 - r.data.prefix.length - r.data.codeLength >= 4 ? r.data : null
}

function ean13Ok(code: string) {
  const d = [...code].map(Number)
  const sum = d.slice(0, 12).reduce((s, n, i) => s + n * (i % 2 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === d[12]
}

/** Lee una etiqueta de balanza; null si el código no es una (otro largo, otro prefijo o dígito verificador malo). */
export function parseScaleCode(code: string, cfg: ScaleConfig | null): { plu: string; value: number } | null {
  if (!cfg || !/^\d{13}$/.test(code) || !code.startsWith(cfg.prefix) || !ean13Ok(code)) return null
  const start = cfg.prefix.length
  const plu = code.slice(start, start + cfg.codeLength)
  const value = Number(code.slice(start + cfg.codeLength, 12))
  return Number(plu) > 0 && value > 0 ? { plu, value } : null
}

type Item = { codes?: string[]; price: number; saleUnit?: string | null }

/**
 * Producto y cantidad de una etiqueta de balanza. El producto lleva como código el de la balanza (con o sin ceros:
 * 1234, 01234) o la etiqueta completa sin peso (2012340). Peso: en gramos, para productos por kilo o litro.
 * Precio: la cantidad sale de dividir por el precio del producto.
 */
/** `priceDecimals`: en monedas con centavos, el precio de la etiqueta viene en centavos. */
export function findScaleItem<T extends Item>(products: T[], code: string, cfg: ScaleConfig | null, priceDecimals = 0): { product: T; quantity: number } | null {
  const read = parseScaleCode(code, cfg)
  if (!read || !cfg) return null
  const plu = String(Number(read.plu))
  const full = codeKey(cfg.prefix + read.plu)
  const product = products.find((p) => (p.codes ?? []).some((c) => /^\d+$/.test(c) && (String(Number(c)) === plu || codeKey(c) === full)))
  if (!product) return null
  const unit = saleUnitOf(product.saleUnit)
  const quantity =
    cfg.value === "weight" ? (allowsDecimals(unit) ? read.value / 1000 : null) : product.price > 0 ? read.value / 10 ** priceDecimals / product.price : null
  if (quantity === null || !(quantity > 0)) return null
  // Por unidad no se venden fracciones; con decimales, hasta gramos.
  const q = allowsDecimals(unit) ? Math.round(quantity * 1000) / 1000 : Math.max(1, Math.round(quantity))
  return q > 0 ? { product, quantity: q } : null
}
