import { VAT_CL, vatFromGross } from "@/lib/vat"

// OrdenFiscal: tipos y cuentas. Todo lo que toca impuestos se calcula aquí con reglas fijas; la IA solo transcribe.

export type Direction = "PURCHASE" | "SALE"
export type FiscalSource = "xml" | "rcv" | "timbre" | "ia" | "pdf" | "manual"

/** Quién manda si el mismo documento llega por dos lados: el XML, luego el registro del SII y al final lo leído de una imagen. */
export const SOURCE_RANK: Record<FiscalSource, number> = { manual: 0, pdf: 1, ia: 1, timbre: 2, rcv: 3, xml: 4 }
export const SOURCE_LABEL: Record<FiscalSource, string> = { xml: "XML", rcv: "Registro del SII", timbre: "Timbre electrónico", ia: "Leído con IA", pdf: "Texto del PDF", manual: "Escrito a mano" }

type DocType = { label: string; /** Da derecho a descontar IVA. */ credit?: boolean; /** Resta (nota de crédito). */ minus?: boolean; exemptOnly?: boolean }
/** Códigos del SII que puede llevar un documento del registro. */
export const DOC_TYPES: Record<number, DocType> = {
  30: { label: "Factura en papel", credit: true },
  32: { label: "Factura exenta en papel", exemptOnly: true },
  33: { label: "Factura", credit: true },
  34: { label: "Factura exenta", exemptOnly: true },
  35: { label: "Boleta en papel" },
  38: { label: "Boleta exenta en papel", exemptOnly: true },
  39: { label: "Boleta" },
  41: { label: "Boleta exenta", exemptOnly: true },
  45: { label: "Factura de compra en papel" },
  46: { label: "Factura de compra" },
  55: { label: "Nota de débito en papel", credit: true },
  56: { label: "Nota de débito", credit: true },
  60: { label: "Nota de crédito en papel", credit: true, minus: true },
  61: { label: "Nota de crédito", credit: true, minus: true },
}
export const docLabel = (type: number | null) => (type === null ? "Documento sin identificar" : (DOC_TYPES[type]?.label ?? `Documento tipo ${type}`))
export const isCreditNote = (type: number | null) => Boolean(type && DOC_TYPES[type]?.minus)
export const isDebitNote = (type: number | null) => type === 55 || type === 56
export const signOf = (type: number | null) => (isCreditNote(type) ? -1 : 1)

/** IVA retenido por quien compra: no se suma al total, se resta. Los demás impuestos adicionales se suman. */
export const isRetention = (code: number) => [15, 30, 31, 32, 33, 34, 36, 37, 38, 39, 41, 46, 47, 48, 49, 301, 321, 331, 341, 361, 371, 481].includes(code)

export type ParsedItem = { code: string | null; description: string; quantity: number; unit: string | null; amount: number; exempt: boolean; taxCode: number | null }
export type ParsedDoc = {
  type: number | null
  folio: string | null
  issuerRut: string | null
  issuerName: string | null
  receiverRut: string | null
  receiverName: string | null
  /** "AAAA-MM-DD" */
  date: string | null
  dueDate: string | null
  net: number
  exempt: number
  vat: number
  vatLost: number
  otherTax: number
  total: number
  refType: number | null
  refFolio: string | null
  items: ParsedItem[]
  notes: string[]
}

/** Siempre el mismo texto para el mismo documento, venga de donde venga. Null si falta algo para reconocerlo. */
export function docKey(direction: Direction, partyRut: string | null, type: number | null, folio: string | null) {
  if (!type || !folio || (direction === "PURCHASE" && !partyRut)) return null
  return `${direction}:${direction === "PURCHASE" ? partyRut : ""}:${type}:${folio.replace(/^0+/, "")}`
}

export type Oriented = { direction: Direction; partyRut: string | null; partyName: string | null }
/**
 * ¿Es compra o venta de este negocio? Null si no lo emitió ni lo recibió. La factura de compra (45 y 46) es al revés:
 * la emite quien compra; también las notas que la corrigen.
 */
export function orient(d: ParsedDoc, ownRut: string): Oriented | null {
  const reverse = d.type === 45 || d.type === 46 || d.refType === 45 || d.refType === 46
  const issuer = { partyRut: d.issuerRut, partyName: d.issuerName }
  const receiver = { partyRut: d.receiverRut, partyName: d.receiverName }
  if (d.issuerRut === ownRut) return { direction: reverse ? "PURCHASE" : "SALE", ...receiver }
  if (d.receiverRut === ownRut) return { direction: reverse ? "SALE" : "PURCHASE", ...issuer }
  return null
}

export type Figures = { type: number | null; net: number; exempt: number; vat: number; vatLost: number; otherTax: number; total: number }

/** Reparte un total con IVA incluido y sin nada exento: neto e IVA, sin perder un peso. */
export function splitTotal(total: number) {
  const vat = vatFromGross(total, VAT_CL)
  return { net: total - vat, vat, exempt: 0, vatLost: 0, otherTax: 0 }
}

// ─── Mes tributario e IVA que se puede descontar ───────────────────────────

/** Motivos por los que el IVA de una factura no se descuenta (art. 23 de la ley del IVA). */
export const NO_VAT: Record<string, string> = {
  personal: "No es para el negocio",
  auto: "Automóvil o camioneta tipo jeep, y sus gastos",
  exento: "Es para vender algo exento de IVA",
  otro: "Otro motivo",
}

/** El documento con su IVA como de verdad cuenta: si la persona decidió no descontarlo, pasa entero al costo. */
export const withVat = <T extends Figures & { noVat?: string | null }>(d: T): T => (d.noVat && d.vat ? { ...d, vat: 0, vatLost: d.vatLost + d.vat } : d)

export const addMonths = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}
/** Una factura se declara en el mes en que se emitió o, si llegó tarde, en uno de los dos siguientes (art. 24). */
export const taxPeriods = (issueMonth: string) => [issueMonth, addMonths(issueMonth, 1), addMonths(issueMonth, 2)]

/** ¿Lo respalda el XML o el registro del SII, o solo lo que se leyó o escribió de un papel? */
export const isVerified = (d: { source: string; inRcv: boolean; rcvTotal: number | null; total: number }) => d.source === "xml" || d.source === "rcv" || (d.inRcv && d.rcvTotal === d.total)

export type VatCredit = { state: "si" | "no" | "revisar"; text: string }
/** ¿Se puede descontar el IVA de esta compra? `issueMonth` es el mes de emisión ("AAAA-MM"). */
export function vatCredit(d: Figures & { source: string; inRcv: boolean; rcvTotal: number | null; noVat?: string | null; period: string }, issueMonth: string | null): VatCredit {
  const t = d.type === null ? null : DOC_TYPES[d.type]
  if (!t) return { state: "revisar", text: "Falta saber qué documento es." }
  if (d.type === 45 || d.type === 46) return { state: "revisar", text: "Es una factura de compra: su IVA lo revisa tu contador y aquí no se descuenta." }
  if (!t.credit) return { state: "no", text: `Una ${t.label.toLowerCase()} no permite descontar IVA.` }
  if (d.noVat) return { state: "no", text: `Decidiste no descontarlo: ${(Object.hasOwn(NO_VAT, d.noVat) ? NO_VAT[d.noVat] : NO_VAT.otro).toLowerCase()}.` }
  if (!d.vat) return { state: "no", text: d.vatLost ? "El registro del SII lo marca como no recuperable." : "El documento no trae IVA." }
  if (issueMonth && !taxPeriods(issueMonth).includes(d.period)) return { state: "revisar", text: "El mes tributario está fuera de plazo: es el de emisión o uno de los dos siguientes." }
  if (!isVerified(d)) return { state: "revisar", text: "Falta confirmarlo con su XML o con el registro del SII." }
  if (d.vatLost) return { state: "si", text: "Se descuenta en parte: el resto figura como no recuperable." }
  return { state: "si", text: isCreditNote(d.type) ? "Resta del IVA que descuentas." : "Se descuenta." }
}

/**
 * Cómo queda en un gasto para que el IVA que se descuenta sea el del documento: lo exento, los impuestos específicos y
 * el IVA no recuperable van en `specificTax` (parte del costo que no descuenta).
 */
export function expenseFigures(d: Figures) {
  const sign = signOf(d.type)
  const invoiced = Boolean(d.type && DOC_TYPES[d.type]?.credit) && d.vat > 0
  // Si solo se recupera una parte del IVA, el resto del neto también queda fuera de lo que descuenta.
  const base = d.vatLost ? Math.round((d.vat * (1 + VAT_CL)) / VAT_CL) : d.net + d.vat
  return { amount: sign * d.total, hasInvoice: invoiced, specificTax: invoiced ? sign * Math.max(0, d.total - base) : 0 }
}

export type Issue = { text: string; blocks: boolean }
export type Confidence = "alta" | "media" | "baja"
export type Checkable = Figures & {
  source: string
  folio: string | null
  partyRut: string | null
  direction: string
  date: Date | null
  stamped: boolean
  inRcv: boolean
  rcvTotal: number | null
  notes: string[]
  items: { amount: number; exempt: boolean }[]
}

/** Revisa un documento con reglas fijas. Lo que "blocks" hay que corregirlo antes de aprobar; lo demás es para mirarlo. */
export function checkDocument(d: Checkable, now = new Date()): { level: Confidence; issues: Issue[] } {
  const issues: Issue[] = []
  const block = (text: string) => issues.push({ text, blocks: true })
  const warn = (text: string) => issues.push({ text, blocks: false })
  const t = d.type === null ? null : DOC_TYPES[d.type]
  if (!t) block("Falta saber qué tipo de documento es.")
  if (!d.folio) block("Falta el número (folio).")
  // En una venta con boleta o factura en papel puede no haber RUT del cliente; en una compra siempre hay emisor.
  if (d.direction === "PURCHASE" && !d.partyRut) block("Falta el RUT del emisor o no es válido.")
  if (!d.date) block("Falta la fecha.")
  else if (d.date.getTime() > now.getTime() + 36 * 3600_000) block("La fecha es futura.")
  else if (now.getTime() - d.date.getTime() > 6 * 366 * 86_400_000) warn("El documento tiene más de 6 años.")
  if (d.total <= 0) block("Falta el total.")
  else if (Math.abs(d.net + d.exempt + d.vat + d.vatLost + d.otherTax - d.total) > 1) block("El neto, lo exento, el IVA y los otros impuestos no suman el total.")
  const vat = d.vat + d.vatLost
  if (t?.exemptOnly && (vat || d.net)) block("Es un documento exento, pero trae neto o IVA.")
  else if (Math.abs(vat - Math.round(d.net * VAT_CL)) > 2) (d.source === "xml" || d.source === "rcv" ? warn : block)("El IVA no es el 19 % del neto.")
  if (d.rcvTotal !== null && d.rcvTotal !== d.total) warn("El total no es el mismo que informa el registro del SII.")
  if (d.type === 45 || d.type === 46) warn("Es una factura de compra con retención: su IVA no se descuenta aquí. Revísala con tu contador.")
  if (d.source !== "xml" && d.items.length) {
    const sum = d.items.reduce((s, i) => s + i.amount, 0)
    const slack = d.items.length + 1
    if (![d.net + d.exempt, d.total - d.otherTax, d.total].some((x) => Math.abs(x - sum) <= slack)) warn("Los productos no suman el neto: puede haber un descuento, o falta una línea.")
  }
  for (const n of d.notes) warn(n)
  if (!isVerified(d) && !issues.length && !d.stamped) warn(d.source === "pdf" ? "Se leyó del PDF: compara las cifras con el documento." : "Se leyó de una imagen: compara las cifras con el documento.")
  return { level: issues.some((i) => i.blocks) ? "baja" : issues.length ? "media" : "alta", issues }
}

/**
 * Lo que costó cada línea con sus impuestos, para que la suma sea el total de la factura: reparte neto e IVA entre lo
 * afecto, lo exento entre lo exento, y los impuestos adicionales entre las líneas que los llevan. Incluye así los
 * descuentos globales. El costo de los productos se guarda con IVA, como en el resto del sistema.
 */
export function lineCosts(d: Figures, items: { amount: number; exempt: boolean; taxCode: number | null }[]) {
  const taxed = items.filter((i) => !i.exempt)
  const sum = (list: typeof items) => list.reduce((s, i) => s + i.amount, 0)
  const taxedSum = sum(taxed)
  const exemptSum = sum(items.filter((i) => i.exempt))
  const withTax = items.some((i) => i.taxCode) ? items.filter((i) => i.taxCode) : items
  const extraSum = sum(withTax)
  return items.map((i) => {
    const base = i.exempt ? (exemptSum ? (i.amount * d.exempt) / exemptSum : i.amount) : taxedSum ? (i.amount * (d.net + d.vat + d.vatLost)) / taxedSum : i.amount
    const extra = extraSum && withTax.includes(i) ? (i.amount * d.otherTax) / extraSum : 0
    return Math.round(base + extra)
  })
}

// ─── Parecidos ──────────────────────────────────────────────────────────────

export const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d)[.,](\d)/g, "$1.$2")
    .replace(/(\d)\s*(kgs?|grs?|g|lts?|l|ml|cc|un|u|mts?|m)\b/g, "$1$2")
    .replace(/[^a-z0-9.]+/g, " ")
    .trim()

const tokens = (s: string) => new Set(plain(s).split(" ").filter((w) => w.length > 1 && !["de", "la", "el", "los", "las", "con", "para", "spa", "ltda", "limitada", "sa", "eirl"].includes(w)))

/** Cuánto se parecen dos nombres, de 0 a 1 (palabras en común). */
export function similarity(a: string, b: string) {
  const x = tokens(a)
  const y = tokens(b)
  if (!x.size || !y.size) return 0
  let common = 0
  for (const w of x) if (y.has(w)) common++
  return (2 * common) / (x.size + y.size)
}

export type MatchProduct = { id: string; name: string; codes: string[] }
export type ProductMatch = { productId: string; factor: number; sure: boolean; why: string }
export type KnownItem = { code: string | null; description: string; productId: string; factor: number }

/** A qué producto corresponde una línea: por código, por lo que ya se aprobó con ese proveedor o, como sugerencia, por el nombre. */
export function matchProduct(item: { code: string | null; description: string }, products: MatchProduct[], known: KnownItem[]): ProductMatch | null {
  const name = plain(item.description)
  const exists = (id: string) => products.some((p) => p.id === id)
  const before = known.find((k) => exists(k.productId) && ((item.code && k.code === item.code) || plain(k.description) === name))
  if (before) return { productId: before.productId, factor: before.factor, sure: true, why: "Como la última vez" }
  const byCode = item.code && item.code.length >= 6 ? products.find((p) => p.codes.includes(item.code!)) : undefined
  if (byCode) return { productId: byCode.id, factor: 1, sure: true, why: "Mismo código" }
  const best = products.map((p) => ({ p, s: plain(p.name) === name ? 1 : similarity(p.name, item.description) })).sort((a, b) => b.s - a.s)
  if (!best.length || best[0].s < 0.6 || (best[1] && best[1].s === best[0].s)) return null
  return { productId: best[0].p.id, factor: 1, sure: false, why: "Nombre parecido" }
}

export type LinkRow = { id: string; amount: number; date: Date; supplierId?: string | null }
/** Qué registros podrían ser este documento: mismo monto, fechas cercanas y, si se sabe, el mismo proveedor. */
export function candidatesFor<T extends LinkRow>(doc: { total: number; date: Date | null; supplierId?: string | null }, rows: T[], days: number) {
  if (!doc.date) return []
  const at = doc.date.getTime()
  const gap = (r: T) => Math.abs(r.date.getTime() - at)
  return rows
    .filter((r) => r.amount === doc.total && gap(r) <= days * 86_400_000 && !(doc.supplierId && r.supplierId && r.supplierId !== doc.supplierId))
    .sort((a, b) => gap(a) - gap(b))
}

/** Parejas seguras: el documento tiene un solo registro posible y ese registro, un solo documento. Lo demás se decide a mano. */
export function surePairs<T extends LinkRow>(docs: { id: string; total: number; date: Date | null; supplierId?: string | null }[], rows: T[], days: number) {
  const byAmount = Map.groupBy(rows, (r) => r.amount)
  const options = docs.map((d) => ({ d, c: candidatesFor(d, byAmount.get(d.total) ?? [], days) }))
  const uses = new Map<string, number>()
  for (const o of options) for (const r of o.c) uses.set(r.id, (uses.get(r.id) ?? 0) + 1)
  return options.flatMap((o) => (o.c.length === 1 && uses.get(o.c[0].id) === 1 ? [{ docId: o.d.id, row: o.c[0] }] : []))
}

// ─── Resumen del mes ────────────────────────────────────────────────────────

export type MonthDoc = Figures & { direction: string }
export function fiscalTotals(docs: MonthDoc[], receipts = 0, receiptsExempt = 0) {
  const add = (direction: Direction) =>
    docs
      .filter((d) => d.direction === direction)
      .reduce(
        (s, d) => {
          const k = signOf(d.type)
          const credits = direction === "SALE" || Boolean(d.type && DOC_TYPES[d.type]?.credit)
          return { count: s.count + 1, net: s.net + k * d.net, exempt: s.exempt + k * d.exempt, vat: s.vat + (credits ? k * d.vat : 0), otherTax: s.otherTax + k * d.otherTax, total: s.total + k * d.total }
        },
        { count: 0, net: 0, exempt: 0, vat: 0, otherTax: 0, total: 0 },
      )
  const purchases = add("PURCHASE")
  const sales = add("SALE")
  const receiptsVat = vatFromGross(receipts, VAT_CL)
  const debit = sales.vat + receiptsVat
  return { purchases, sales, receiptsVat, salesTotal: sales.total + receipts + receiptsExempt, debit, credit: purchases.vat, balance: debit - purchases.vat }
}
