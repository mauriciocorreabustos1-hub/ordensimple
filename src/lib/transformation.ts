import { roundQuantity, saleUnitOf, validQuantity } from "@/lib/units"

// Un producto que se convierte en otros (despiece, porcionado, envasado): merma, rendimiento y reparto del costo.

export type OutputInput = { quantity: number; unit: string; price: number }

export type TransformationResult =
  | { ok: false; message: string }
  | { ok: true; waste: number; /** Lo aprovechado sobre lo usado (0 a 1). */ yieldRatio: number; /** Lo que costó lo que se usó. */ cost: number; /** Costo por medida de cada producto obtenido. */ unitCosts: number[] }

/**
 * El costo de lo usado se reparte según lo que vale en venta cada producto obtenido: el lomo carga más costo que el
 * hueso. Si alguno no tiene precio, se reparte por cantidad. La merma no se pierde: encarece lo que sí se obtuvo.
 * `waste` solo se usa cuando se obtiene algo en otra medida (no se puede restar kilos de unidades).
 */
export function transform(source: { quantity: number; unit: string; unitCost: number }, outputs: OutputInput[], waste = 0): TransformationResult {
  if (!validQuantity(source.quantity, source.unit)) return { ok: false, message: "Revisa cuánto usaste." }
  if (!outputs.length) return { ok: false, message: "Agrega al menos un producto obtenido." }
  if (outputs.some((o) => !validQuantity(o.quantity, o.unit))) return { ok: false, message: "Revisa la cantidad de cada producto obtenido." }
  const unit = saleUnitOf(source.unit)
  const same = roundQuantity(outputs.filter((o) => saleUnitOf(o.unit) === unit).reduce((s, o) => s + o.quantity, 0), unit)
  const comparable = unit !== "u" && outputs.every((o) => saleUnitOf(o.unit) === unit)
  if (unit !== "u" && same > source.quantity + 1e-9) return { ok: false, message: "Obtuviste más de lo que usaste. Revisa las cantidades." }
  const lost = comparable ? roundQuantity(source.quantity - same, unit) : roundQuantity(waste, unit)
  if (lost < 0 || lost >= source.quantity) return { ok: false, message: "La merma no puede ser igual o mayor que lo que usaste." }
  if (!comparable && unit !== "u" && same + lost > source.quantity + 1e-9) return { ok: false, message: "Lo obtenido más la merma supera lo que usaste." }

  const cost = Math.round(source.quantity * source.unitCost)
  const byPrice = outputs.every((o) => o.price > 0)
  const weights = outputs.map((o) => (byPrice ? o.quantity * o.price : o.quantity))
  const total = weights.reduce((s, w) => s + w, 0)
  return { ok: true, waste: lost, yieldRatio: (source.quantity - lost) / source.quantity, cost, unitCosts: outputs.map((o, i) => Math.round((cost * weights[i]) / total / o.quantity)) }
}
