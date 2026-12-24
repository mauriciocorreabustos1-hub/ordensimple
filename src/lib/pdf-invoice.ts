import { DOC_TYPES, splitTotal, type ParsedDoc, type ParsedItem } from "@/lib/fiscal"
import { isoDay } from "@/lib/dte"
import { parseRut } from "@/lib/rut"

// Lee el texto de una factura chilena en PDF. Cada sistema la dibuja distinto, así que solo se toma lo que está rotulado
// y las cifras se aceptan únicamente si cuadran entre sí. Lo que no se reconoce queda vacío: nunca se adivina.

const MAX_LINES = 600
const MAX_LINE = 400
const TITLE = /(NOTA DE CREDITO|NOTA DE DEBITO|GUIA DE DESPACHO|LIQUIDACION[- ]FACTURA|FACTURA DE COMPRA|FACTURA DE EXPORTACION|FACTURA NO AFECTA O EXENTA|FACTURA EXENTA|FACTURA|BOLETA NO AFECTA O EXENTA|BOLETA EXENTA|BOLETA)(?: DE VENTAS?)?(?: Y SERVICIOS)?(?: NO AFECTA O EXENTA| EXENTA)? ELECTRONICA/
const RUT = /(?<![\d.])(?:\d{1,2}\.\d{3}\.\d{3}|\d{7,8}) ?- ?[\dK](?![\dK])/g
const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"]
const DATE = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)|(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)|(?<!\d)(\d{1,2})(?: DE |[-/ ])(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEPT?|SET|OCT|NOV|DIC)[A-Z]{0,7}\.?(?: DEL? |[-/ ,]{1,2})(\d{4})(?!\d)/g

const typeOf = (title: string) => {
  const exempt = title.includes("EXENTA")
  if (title.startsWith("NOTA DE CREDITO")) return 61
  if (title.startsWith("NOTA DE DEBITO")) return 56
  if (title.startsWith("FACTURA DE COMPRA")) return 46
  if (title.startsWith("BOLETA")) return exempt ? 41 : 39
  if (/^(GUIA|LIQUIDACION|FACTURA DE EXPORTACION)/.test(title)) return null
  return exempt ? 34 : 33
}

/** Mayúsculas y sin tildes, letra por letra para que cada posición siga siendo la misma que en el original. */
const flat = (s: string) =>
  [...s]
    .map((c) => {
      const f = c.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
      return f.length === c.length ? f : c
    })
    .join("")

function datesIn(s: string) {
  return [...s.matchAll(DATE)].flatMap((m) => {
    const month = m[8] ? MONTHS.indexOf(m[8] === "SET" ? "SEP" : m[8].slice(0, 3)) + 1 : Number(m[2] ?? m[5])
    const day = isoDay(`${m[1] ?? m[6] ?? m[9]}-${String(month).padStart(2, "0")}-${(m[3] ?? m[4] ?? m[7]).padStart(2, "0")}`)
    return day ? [day] : []
  })
}

/** La fecha que sigue a un rótulo, en su línea o en la de abajo si es una tabla. */
function dateAfter(lines: string[], label: RegExp, pick: "first" | "last" = "first") {
  for (const [n, line] of lines.entries()) {
    const m = label.exec(line)
    if (!m) continue
    const here = datesIn(line.slice(m.index))
    if (here.length) return here[0]
    const below = /\d/.test(line.slice(m.index)) ? [] : datesIn(lines[n + 1] ?? "")
    if (below.length) return pick === "first" ? below[0] : below.at(-1)!
  }
  return null
}

const LABELS: [string, RegExp][] = [
  ["skip", /^(?:SUB ?TOTAL|TOTAL (?:ITEMS?|UNIDADES|CANTIDAD|KILOS|BULTOS|LINEAS|DESCUENTOS?|DCTO)|SALDO(?: ANTERIOR)?|DESCUENTOS?|RECARGOS?|(?:MONTO )?NO FACTURABLE|PERIODO ANTERIOR)(?![A-Z])/],
  ["net", /^(?:(?:MONTO |TOTAL |VALOR )?(?:NETO|AFECTO))(?![A-Z])/],
  ["exempt", /^(?:(?:MONTO |TOTAL |VALOR )?EXENTO)(?![A-Z])/],
  ["vat", /^(?:(?:MONTO |TOTAL )?(?:I\.V\.A\.?|IVA))(?![A-Z])/],
  ["other", /^(?:(?:TOTAL )?(?:IMP(?:UESTOS?|TO)?\.? ?(?:ADIC(?:IONAL(?:ES)?)?|ESPECIFICOS?|ESP)|ILA|IABA|OTROS IMPUESTOS|IEC|IEV))(?![A-Z])/],
  ["total", /^(?:(?:MONTO |VALOR )?TOTAL(?: A PAGAR| FACTURA| DOCUMENTO)?)(?![A-Z])/],
]
type Cell = { label: string } | { value: number }

function cells(line: string): Cell[] {
  const out: Cell[] = []
  const s = line.replace(/\(?\d{1,2}(?:[.,]\d{1,2})? ?%\)?/g, " ")
  for (let i = 0; i < s.length; ) {
    const rest = s.slice(i, i + 60)
    if (i === 0 || !/[A-Z0-9.,]/.test(s[i - 1])) {
      const label = LABELS.find(([, re]) => re.test(rest))
      if (label) {
        out.push({ label: label[0] })
        i += label[1].exec(rest)![0].length
        continue
      }
      const n = /^(?:\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*|\d{1,10})(?:[.,]\d{1,2})?(?![\d.,]*\d|[-/]\d)/.exec(rest)
      if (n) {
        out.push({ value: Number(n[0].replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "")) })
        i += n[0].length
        continue
      }
    }
    i++
  }
  return out
}

/** Neto, exento, IVA, otros impuestos y total. Las cifras solo valen si suman el total. */
function amounts(lines: string[], stampTotal?: number) {
  const seen: Record<string, number[]> = { net: [], exempt: [], vat: [], other: [], total: [] }
  for (const [n, line] of lines.entries()) {
    const row = cells(line)
    const labels = row.flatMap((c) => ("label" in c ? [c.label] : []))
    if (!labels.length) continue
    if (labels.length === row.length) {
      // Rótulos en una fila y sus cifras en la de abajo.
      const below = cells(lines[n + 1] ?? "").flatMap((c) => ("value" in c ? [c.value] : []))
      if (below.length === labels.length) labels.forEach((l, i) => seen[l]?.push(below[i]))
      continue
    }
    let label: string | null = null
    let value: number | null = null
    const close = () => {
      if (label && value !== null) seen[label]?.push(value)
      value = null
    }
    for (const c of row) {
      if ("label" in c) {
        close()
        label = c.label
      } else value = c.value
    }
    close()
  }
  const last = (k: string) => seen[k].at(-1) ?? 0
  const figures = { net: last("net"), exempt: last("exempt"), vat: last("vat"), vatLost: 0, otherTax: last("other") }
  const sum = figures.net + figures.exempt + figures.vat + figures.otherTax
  const totals = stampTotal ? [stampTotal] : [...seen.total].reverse()
  if (sum > 0 && totals.includes(sum)) return { figures: { ...figures, total: sum }, exact: true }
  // "Total a pagar" puede sumar un saldo anterior: sin cuadrar, el total es el último que se leyó.
  return { figures: { ...figures, total: totals.find((t) => t > 0) ?? 0 }, exact: false }
}

const UNIT = /^(UN|UNI|UNID|UNIDAD|UND|U|KG|KGS|KILO|GR|G|LT|LTS|L|ML|MT|MTS|M|M2|M3|CJ|CAJA|CAJAS|SACO|PACK|PAQ|BOL|BOLSA|DOC|DISPLAY|HR|HRS|BID|TIRA|ROLLO|PAR)\.?$/
/** Las lecturas posibles de un número: "1.500" puede ser mil quinientos o uno y medio. */
function readings(cell: string) {
  const s = cell.replace(/[$ ]/g, "")
  const out: number[] = []
  if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,6})?$/.test(s)) out.push(Number(s.replace(/\./g, "").replace(",", ".")))
  if (/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,6})?$/.test(s)) out.push(Number(s.replace(/,/g, "")))
  return [...new Set(out)].filter((n) => n < 2_000_000_000)
}

/**
 * Las líneas del detalle. Cada una debe cuadrar (cantidad por precio, menos su descuento, da su monto) y todas juntas deben
 * sumar la factura. Si algo no cuadra no se entrega ninguna: es mejor anotarlas a mano que llevar un error al inventario.
 */
function itemsIn(raw: string[], lines: string[], f: { net: number; exempt: number; total: number }): ParsedItem[] {
  const head = lines.findIndex((l) => /DESCRIPCION|DETALLE|PRODUCTO|GLOSA|ARTICULO/.test(l) && /CANT|PRECIO|P\. ?UNIT|TOTAL|VALOR|MONTO/.test(l) && l.includes("\t"))
  if (head < 0) return []
  const priceFirst = lines[head].search(/PRECIO|UNIT/) >= 0 && lines[head].search(/PRECIO|UNIT/) < lines[head].search(/CANT/)
  const items: ParsedItem[] = []
  for (let n = head + 1; n < lines.length && items.length < 300; n++) {
    const row = cells(lines[n])
    if (row[0] && "label" in row[0] && row.length > 1) break
    const parts = raw[n].split("\t").map((p) => p.trim()).filter(Boolean)
    if (parts.length > 14) return []
    const nums = parts.map(readings)
    const last = nums.findLastIndex((r) => r.length > 0)
    const name = parts.reduce((best, p, i) => (!nums[i].length && /\p{L}{2}/u.test(p) && !UNIT.test(flat(p)) && p.length > (parts[best]?.length ?? 0) ? i : best), -1)
    if (name < 0 || last <= name) continue
    const amount = nums[last].find(Number.isInteger)
    if (!amount) continue
    let description = parts[name]
    const between = nums.map((r, i) => ({ r, i })).filter((x) => x.i < last && x.r.length)
    let best: { quantity: number; miss: number } | null = null
    const discounts = [0, ...between.flatMap((x) => x.r)]
    const percents = parts.flatMap((p) => (/^\d{1,2}([.,]\d{1,2})? ?%$/.test(p) ? [Number(p.replace(/[% ]/g, "").replace(",", "."))] : []))
    for (const a of between)
      for (const b of between) {
        if (b.i <= a.i) continue
        const [q, p] = priceFirst ? [b, a] : [a, b]
        for (const quantity of q.r)
          for (const price of p.r)
            for (const gross of [quantity * price, ...percents.map((x) => quantity * price * (1 - x / 100))])
              for (const less of discounts) {
                const miss = Math.abs(gross - less - amount) + (less ? 0.01 : 0)
                if (quantity > 0 && miss <= Math.max(1, Math.min(quantity * 0.5, amount * 0.005)) && (!best || miss <= best.miss)) best = { quantity, miss }
              }
      }
    if (!best) {
      // La cantidad puede venir pegada a la descripción, o la línea traer solo su monto.
      const tail = / (\d{1,6}(?:[.,]\d{1,3})?)$/.exec(description)
      const price = between.filter((x) => x.i > name).at(-1)
      const glued = tail && price && readings(tail[1]).find((q) => price.r.some((p) => Math.abs(q * p - amount) <= 1))
      if (glued) {
        best = { quantity: glued, miss: 0 }
        description = description.slice(0, tail.index)
      } else if (!between.some((x) => x.i > name)) best = { quantity: 1, miss: 0 }
      else return []
    }
    const code = parts.find((p, i) => i < name && /^(?=.*\d)[\w./-]{3,40}$/.test(p)) ?? null
    const unit = parts.find((p) => UNIT.test(flat(p))) ?? null
    const exempt = f.net === 0 || parts.some((p, i) => i !== name && /^\(?(E|EX|EXE|EXENTO)\)?$/.test(flat(p)))
    items.push({ code, description: description.slice(0, 200), quantity: best.quantity, unit: unit?.slice(0, 10) ?? null, amount, exempt, taxCode: null })
  }
  const sum = (list: ParsedItem[]) => list.reduce((s, i) => s + i.amount, 0)
  const slack = Math.min(items.length, 5)
  const calza = (x: number, y: number) => Math.abs(x - y) <= slack
  if (!items.length || ![f.net + f.exempt, f.total].some((t) => calza(sum(items), t))) return []
  // Con una parte exenta hay que saber cuál es: de eso depende el costo de cada producto.
  return f.net && f.exempt && !calza(sum(items.filter((i) => i.exempt)), f.exempt) ? [] : items
}

/** `own` es el RUT del negocio: sirve para no confundirlo con el de quien emite. Null si no parece un documento tributario. */
export function parseInvoiceText(text: string, own: string, stamp?: ParsedDoc | null): ParsedDoc | null {
  const raw = text
    .split("\n")
    .slice(0, MAX_LINES)
    .map((l) => l.slice(0, MAX_LINE).replace(/[^\S\t]+/g, " ").trim())
    .filter(Boolean)
  const lines = raw.map(flat)
  const at = lines.findIndex((l) => TITLE.test(l))
  if (at < 0 && !stamp) return null
  const title = at < 0 ? null : TITLE.exec(lines[at])!
  const type = stamp?.type ?? (title && typeOf(title[0]))
  const top = Math.max(at, 0)
  const notes: string[] = []
  if (title && typeOf(title[0]) === null && !stamp) notes.push("Parece una guía de despacho u otro documento que no se registra como compra o venta.")

  // El folio va junto al título, en el mismo recuadro.
  let folio = stamp?.folio ?? null
  for (let n = top; title && !folio && n <= top + 4 && n < lines.length; n++) {
    const line = n === at ? lines[n].slice(title.index + title[0].length) : lines[n]
    const found = [...line.matchAll(/(?:(?:^|[\s(])N ?(?:[°º.]|RO\.?|O\.?|UMERO)|FOLIO)[°º.: ]*(\d[\d.]{0,12})(?![\d-])/g)].at(-1)
    const digits = found?.[1].replace(/\D/g, "").replace(/^0+/, "")
    if (digits && digits.length <= 10) folio = digits
  }

  const ruts = lines.flatMap((l, line) => [...l.matchAll(RUT)].flatMap((m) => (parseRut(m[0]) ? [{ line, rut: parseRut(m[0])! }] : [])))
  const box = ruts.filter((r) => r.line >= at - 4 && r.line <= at + 1)
  // Con el del recuadro se sabe quién emite; si no está, el primero que no sea el del negocio.
  const issuerRut = stamp?.issuerRut ?? box.filter((r) => r.line <= at).at(-1)?.rut ?? box[0]?.rut ?? ruts.find((r) => r.rut !== own)?.rut ?? null
  const receiverRut = stamp?.receiverRut ?? (issuerRut !== own && ruts.some((r) => r.rut === own) ? own : (ruts.find((r) => r.rut !== issuerRut && r.line > at)?.rut ?? null))

  const buyer = lines.findIndex((l) => /(^|\t)(SENOR(ES)?\b|SENOR\(ES\)|SR\(?E?S?\)?\b|CLIENTE\b|RAZON SOCIAL (CLIENTE|RECEPTOR))/.test(l))
  const company = /(?:^|[\s.,])(S\.? ?A\.?|SPA|S\.P\.A\.?|LTDA\.?|LIMITADA|E\.?I\.?R\.?L\.?)(?=$|[\s,.\t])/
  let issuerName: string | null = null
  for (let n = 0; n < (buyer < 0 ? Math.min(lines.length, top + 4) : buyer) && !issuerName; n++) {
    const part = raw[n].split("\t").find((p) => company.test(flat(p)) && !TITLE.test(flat(p)) && p.length <= 100)
    if (part) issuerName = part.replace(/^(raz[oó]n social|emisor)\s*:?\s*/i, "").trim() || null
  }
  let receiverName: string | null = null
  if (buyer >= 0) {
    const m = /(?:se[nñ]or(?:\(es\)|es)?|sr\(?e?s?\)?\.?|raz[oó]n social (?:cliente|receptor)|cliente)[\s:.]*([^\t]{0,100})/i.exec(raw[buyer])
    receiverName = m?.[1].trim() || raw[buyer].split("\t")[1]?.trim().slice(0, 100) || null
  }

  const clean = lines.filter((l) => !/RESOLUCION|RES\. ?EX|TIMBRE ELECTRONICO/.test(l))
  const date =
    stamp?.date ??
    dateAfter(clean, /(?:FECHA (?:DE )?)?EMISION/) ??
    dateAfter(clean, /FECHA(?! (?:DE )?(?:VENC|PAGO|REF|ORDEN|O\.?C))/) ??
    datesIn(clean.find((l) => / DE [A-Z]+ DEL? \d{4}/.test(l) && datesIn(l).length) ?? "")[0] ??
    null
  const due = dateAfter(clean, /VENC(?:IMIENTO|E|TO)?(?![A-Z])/, "last")

  const read = amounts(lines, stamp?.total)
  const { exact } = read
  let { figures } = read
  const exemptOnly = Boolean(type && DOC_TYPES[type]?.exemptOnly)
  if (!exact && figures.total) {
    if (exemptOnly) figures = { net: 0, exempt: figures.total, vat: 0, vatLost: 0, otherTax: 0, total: figures.total }
    else {
      figures = { ...splitTotal(figures.total), total: figures.total }
      notes.push("El neto y el IVA se calcularon desde el total. Si la factura trae exento u otros impuestos, corrígelos.")
    }
  }

  // Lo que corrige una nota: el documento nombrado después del título, con su número.
  let ref: { type: number; folio: string } | null = null
  for (let n = at + 1; (type === 56 || type === 61) && at >= 0 && n < lines.length && !ref; n++) {
    const t = TITLE.exec(lines[n])
    const num = t && /^\W*(?:N ?[°ºO.]*|NRO\.?|FOLIO)?\W*(\d{1,10})(?![\d.]*[-/]\d|\d)/.exec(lines[n].slice(t.index + t[0].length))
    const code = t && typeOf(t[0])
    if (num && code && num[1] !== folio) ref = { type: code, folio: String(Number(num[1])) }
  }

  const titles = new Set(lines.flatMap((l, n) => (n > at && TITLE.test(l) ? [...`${l.slice(TITLE.exec(l)!.index)} ${lines[n + 1] ?? ""}`.matchAll(/N ?[°º] ?(\d{1,10})/g)].slice(0, 1).map((m) => m[1]) : [])))
  if (type !== 56 && type !== 61 && folio && [...titles].some((f) => f !== folio)) notes.push("El PDF nombra otra factura además de esta. Si trae varias, sube cada una por separado.")

  return {
    type: type ?? null,
    folio,
    issuerRut,
    issuerName: issuerName?.slice(0, 100) ?? null,
    receiverRut,
    receiverName: stamp?.receiverName ?? receiverName,
    date,
    dueDate: due && (!date || due >= date) ? due : null,
    ...figures,
    refType: ref?.type ?? null,
    refFolio: ref?.folio ?? null,
    items: exact ? itemsIn(raw, lines, figures) : [],
    notes,
  }
}
