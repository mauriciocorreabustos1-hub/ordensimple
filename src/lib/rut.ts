/** Dígito verificador (módulo 11) de un RUT chileno. */
function checkDigit(body: string) {
  let sum = 0
  for (let i = body.length - 1, m = 2; i >= 0; i--, m = m === 7 ? 2 : m + 1) sum += Number(body[i]) * m
  const d = 11 - (sum % 11)
  return d === 11 ? "0" : d === 10 ? "K" : String(d)
}

/** "76.123.456-7", "761234567" o "076123456-7" quedan como "76123456-7". Null si el dígito verificador no calza. */
export function parseRut(value: string | null | undefined) {
  const s = (value ?? "").toUpperCase().replace(/[^0-9K]/g, "").replace(/^0+/, "")
  if (!/^\d{6,8}[0-9K]$/.test(s)) return null
  const body = s.slice(0, -1)
  return checkDigit(body) === s.slice(-1) ? `${body}-${s.slice(-1)}` : null
}

/** "76123456-7" como se escribe: "76.123.456-7". */
export function formatRut(rut: string | null | undefined) {
  const [body, dv] = (rut ?? "").split("-")
  return dv ? `${body.replace(/\B(?=(\d{3})+$)/g, ".")}-${dv}` : (rut ?? "")
}
