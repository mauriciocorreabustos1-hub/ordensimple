import { DOC_TYPES, isRetention, type ParsedDoc, type ParsedItem } from "@/lib/fiscal"
import { parseRut } from "@/lib/rut"
import { child, childrenOf, findAll, parseXml, textOf, type XmlNode } from "@/lib/xml"

// Lee documentos tributarios electrónicos según el "Formato DTE" del SII, versión 2.5 (2026-02).

export const MAX_DTES = 200
const MAX_ITEMS = 300
const LIMIT = 2_000_000_000

const amount = (n: XmlNode | undefined, name: string) => {
  const v = Math.round(Number(textOf(n, name) ?? 0))
  return Number.isFinite(v) && Math.abs(v) <= LIMIT ? v : 0
}
export const isoDay = (s: string | null) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) && s >= "2000" ? s : null
}
const docType = (s: string | null) => (s && DOC_TYPES[Number(s)] ? Number(s) : null)
const folioOf = (s: string | null) => (s && /^\d{1,10}$/.test(s) && Number(s) > 0 ? String(Number(s)) : null)

function parseItem(d: XmlNode): ParsedItem | null {
  const description = textOf(d, "NmbItem")?.slice(0, 200)
  // Indicador 2: no se factura (envases, abonos). No es parte del neto.
  const ind = textOf(d, "IndExe")
  if (!description || ind === "2" || ind === "6") return null
  // Si hay varios códigos se prefiere el de barras.
  const codes = childrenOf(d, "CdgItem")
  const code = codes.find((c) => /EAN|GTIN|DUN|UPC/i.test(textOf(c, "TpoCodigo") ?? "")) ?? codes[0]
  const quantity = Number(textOf(d, "QtyItem") ?? 1)
  const tax = Number(textOf(d, "CodImpAdic") ?? 0)
  return {
    code: textOf(code, "VlrCodigo")?.slice(0, 60) ?? null,
    description,
    quantity: Number.isFinite(quantity) && quantity > 0 && quantity < 1e9 ? quantity : 1,
    unit: textOf(d, "UnmdItem")?.slice(0, 10) ?? null,
    amount: amount(d, "MontoItem"),
    exempt: ind === "1",
    taxCode: tax && !isRetention(tax) ? tax : null,
  }
}

/** Los documentos de un XML: uno solo (DTE) o un envío completo (EnvioDTE). `skipped`: los que no son compras ni ventas (guías…). */
export function parseDteXml(source: string): { docs: ParsedDoc[]; skipped: number } {
  const root = parseXml(source)
  const nodes = findAll(root, "Documento")
  const docs: ParsedDoc[] = []
  let skipped = findAll(root, "Exportaciones").length + findAll(root, "Liquidacion").length
  for (const n of nodes) {
    const head = child(n, "Encabezado")
    const id = child(head, "IdDoc")
    const type = docType(textOf(id, "TipoDTE"))
    if (!type) {
      skipped++
      continue
    }
    const issuer = child(head, "Emisor")
    const receiver = child(head, "Receptor")
    const totals = child(head, "Totales")
    const net = amount(totals, "MntNeto")
    const exempt = amount(totals, "MntExe")
    const vat = amount(totals, "IVA")
    const total = amount(totals, "MntTotal")
    const taxes = childrenOf(totals, "ImptoReten").map((t) => ({ code: Number(textOf(t, "TipoImp")), value: amount(t, "MontoImp") }))
    const allExempt = type === 34 || type === 41
    const items = childrenOf(n, "Detalle").slice(0, MAX_ITEMS).flatMap((d) => parseItem(d) ?? [])
    const ref = childrenOf(n, "Referencia").find((r) => docType(textOf(r, "TpoDocRef")))
    const notes: string[] = []
    if (taxes.some((t) => [17, 18, 19].includes(t.code))) notes.push("Trae IVA anticipado (carne o harina): se recupera aparte en el F29. Muéstrasela a tu contador.")
    if (childrenOf(n, "Detalle").length > MAX_ITEMS) notes.push(`Tiene más de ${MAX_ITEMS} líneas: se muestran las primeras.`)
    // Garantías de envases, comisiones y otros cargos que el formato suma al total: se dejan aparte, no como neto.
    let otherTax = taxes.reduce((s, t) => s + (isRetention(t.code) ? -t.value : t.value), 0) - amount(totals, "CredEC")
    const rest = total - net - exempt - vat
    if (Math.abs(rest - otherTax) > 1) {
      notes.push("El total incluye otros cargos además del neto, el IVA y los impuestos.")
      otherTax = rest
    }
    docs.push({
      type,
      folio: folioOf(textOf(id, "Folio")),
      issuerRut: parseRut(textOf(issuer, "RUTEmisor")),
      // La boleta usa RznSocEmisor en vez de RznSoc.
      issuerName: (textOf(issuer, "RznSoc") ?? textOf(issuer, "RznSocEmisor"))?.slice(0, 100) ?? null,
      receiverRut: parseRut(textOf(receiver, "RUTRecep")),
      receiverName: textOf(receiver, "RznSocRecep")?.slice(0, 100) ?? null,
      date: isoDay(textOf(id, "FchEmis")),
      dueDate: isoDay(textOf(id, "FchVenc")),
      net,
      exempt,
      vat,
      vatLost: 0,
      otherTax,
      total,
      refType: docType(textOf(ref, "TpoDocRef")),
      refFolio: ref ? folioOf(textOf(ref, "FolioRef")) : null,
      items: items.map((i) => ({ ...i, exempt: i.exempt || allExempt })),
      notes,
    })
    if (docs.length > MAX_DTES) throw new Error("TOO_MANY")
  }
  return { docs, skipped }
}

/** El timbre (código de barras PDF417 al pie): emisor, tipo, folio, fecha, receptor, total y la primera línea. */
export function parseStamp(source: string): ParsedDoc | null {
  let dd: XmlNode | undefined
  try {
    dd = findAll(parseXml(source.trim()), "DD")[0]
  } catch {
    return null
  }
  const type = docType(textOf(dd, "TD"))
  const folio = folioOf(textOf(dd, "F"))
  const issuerRut = parseRut(textOf(dd, "RE"))
  const total = amount(dd, "MNT")
  if (!dd || !type || !folio || !issuerRut || total <= 0) return null
  return {
    type,
    folio,
    issuerRut,
    issuerName: null,
    receiverRut: parseRut(textOf(dd, "RR")),
    receiverName: textOf(dd, "RSR")?.slice(0, 100) ?? null,
    date: isoDay(textOf(dd, "FE")),
    dueDate: null,
    net: 0,
    exempt: 0,
    vat: 0,
    vatLost: 0,
    otherTax: 0,
    total,
    refType: null,
    refFolio: null,
    items: [],
    notes: [],
  }
}
