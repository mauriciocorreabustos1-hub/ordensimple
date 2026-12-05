// Fórmulas de las calculadoras públicas de IVA y de comisión de tarjetas (puras, para poder probarlas).

export const CL_VAT = 0.19

/** Monto con IVA incluido → neto e IVA. Ej.: $11.900 → neto $10.000 + IVA $1.900. */
export function splitGross(gross: number, rate = CL_VAT) {
  const net = Math.round(gross / (1 + rate))
  return { net, vat: gross - net, gross }
}

/** Monto neto → IVA y total. Ej.: $10.000 → IVA $1.900, total $11.900. */
export function addVat(net: number, rate = CL_VAT) {
  const vat = Math.round(net * rate)
  return { net, vat, gross: net + vat }
}

/**
 * Comisión de la máquina de tarjetas sobre un pago. Si la comisión lleva IVA (lo habitual en Chile, porque es un
 * servicio), el IVA se calcula sobre la comisión, no sobre la venta.
 */
export function cardFee(amount: number, ratePct: number, feeHasVat: boolean, vatRate = CL_VAT) {
  const fee = Math.round((amount * ratePct) / 100)
  const feeVat = feeHasVat ? Math.round(fee * vatRate) : 0
  const discount = fee + feeVat
  return { fee, feeVat, discount, received: amount - discount, effectivePct: amount > 0 ? (discount / amount) * 100 : 0 }
}

/** A cuánto cobrar para que te llegue un monto después de la comisión (redondeado hacia arriba). */
export function chargeToReceive(target: number, ratePct: number, feeHasVat: boolean, vatRate = CL_VAT) {
  const effective = (ratePct / 100) * (feeHasVat ? 1 + vatRate : 1)
  if (effective >= 1) return null
  let charge = Math.ceil(target / (1 - effective))
  // Por los redondeos, se ajusta al peso: el menor precio con el que realmente llega lo pedido.
  while (cardFee(charge, ratePct, feeHasVat, vatRate).received < target) charge++
  while (charge > target && cardFee(charge - 1, ratePct, feeHasVat, vatRate).received >= target) charge--
  return charge
}
