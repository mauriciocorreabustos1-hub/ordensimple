/** Todos los códigos de barras de un producto: el principal (sku) y los adicionales. */
export function productCodes(p: { sku?: string | null; barcodes?: { code: string }[] }) {
  return [p.sku, ...(p.barcodes ?? []).map((b) => b.code)].filter((c): c is string => Boolean(c && c.trim()))
}

/** Sin espacios a los lados ni caracteres invisibles (algunos lectores mandan un salto de línea o un tabulador al final). */
export function cleanCode(raw: string | null | undefined) {
  return (raw ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200d\ufeff]/g, "").trim()
}

/**
 * La forma de comparar: sin mayúsculas, y los códigos de 12 a 14 dígitos sin los ceros de adelante que sobran.
 * Así el EAN-13 "0012345678905" y el UPC-A "012345678905" (el mismo producto, leído por lectores distintos) calzan.
 * El código guardado no se toca: los ceros de adelante se conservan tal como se escribieron.
 */
export function codeKey(raw: string) {
  const code = cleanCode(raw).toLowerCase()
  return /^\d{13,14}$/.test(code) ? code.replace(/^0{1,2}(?=\d{12,})/, "").padStart(12, "0") : code
}

/** Quita espacios, invisibles y repetidos (también los que son el mismo código en EAN y UPC), conservando el orden. */
export function cleanCodes(codes: (string | null | undefined)[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of codes) {
    const code = cleanCode(raw)
    if (!code || seen.has(codeKey(code))) continue
    seen.add(codeKey(code))
    out.push(code)
  }
  return out
}

/** Las formas en que puede estar guardado un código (con o sin los ceros de adelante), para buscarlo en la base. */
export function codeVariants(raw: string) {
  const code = cleanCode(raw)
  if (!/^\d{12,14}$/.test(code)) return [code]
  const base = codeKey(code)
  return [...new Set([code, base, `0${base}`, `00${base}`].filter((c) => c.length <= 14))]
}

/** Busca el producto que tenga ese código exacto entre todos sus códigos. */
export function findByCode<T extends { codes?: string[] }>(products: T[], code: string) {
  const wanted = codeKey(code)
  if (!wanted) return undefined
  return products.find((p) => p.codes?.some((c) => codeKey(c) === wanted))
}

/**
 * Si parece un código de producto con dígito verificador (EAN-8, UPC-A, EAN-13 o GTIN-14) y el último dígito no calza,
 * lo más probable es que esté mal escrito. Los códigos propios del negocio (letras o largos distintos) no se revisan.
 */
export function checkDigitProblem(raw: string) {
  const code = cleanCode(raw)
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return null
  const digits = [...code].map(Number)
  const check = digits.pop()!
  // Desde la derecha, se multiplica por 3 y por 1 alternadamente.
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10 === check ? null : `El código ${code} parece mal escrito: su último dígito no calza. Revísalo o escanéalo.`
}
