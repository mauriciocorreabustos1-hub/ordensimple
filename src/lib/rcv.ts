import { DOC_TYPES, plain, type Direction, type ParsedDoc } from "@/lib/fiscal"
import { isoDay } from "@/lib/dte"
import { parseRut } from "@/lib/rut"

// Archivo "Descargar Detalles" del Registro de Compras y Ventas (sii.cl). Las columnas se buscan por su nombre, no por su
// posición: si el SII agrega o mueve una, se sigue leyendo; si falta una necesaria, se avisa en vez de adivinar.

export class RcvError extends Error {}
export type RcvFile = { direction: Direction; period: string | null; rut: string | null; docs: ParsedDoc[]; skipped: number }

const money = (s: string | undefined) => {
  const v = Number((s ?? "").trim().replace(/\./g, "").replace(",", "."))
  return Number.isFinite(v) && Math.abs(v) <= 2_000_000_000 ? Math.round(v) : 0
}
const day = (s: string | undefined) => {
  const m = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec((s ?? "").trim())
  return m ? isoDay(`${m[3]}-${m[2]}-${m[1]}`) : isoDay((s ?? "").trim().slice(0, 10))
}

export function parseRcv(sheet: string[][], fileName: string): RcvFile {
  if (/PENDIENTE|NO_?INCLUIR|RECLAMAD/i.test(fileName)) throw new RcvError("Ese archivo es de documentos pendientes, reclamados o no incluidos. Descarga el detalle de la pestaña Registro.")
  const head = (sheet[0] ?? []).map(plain)
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const buyer = col("rut proveedor")
  const seller = col("rut cliente")
  const c = {
    type: col("tipo doc", "tipo documento"),
    rut: buyer >= 0 ? buyer : seller,
    name: col("razon social"),
    folio: col("folio"),
    date: col("fecha docto", "fecha documento"),
    exempt: col("monto exento"),
    net: col("monto neto"),
    vat: buyer >= 0 ? col("monto iva recuperable") : col("monto iva"),
    lost: col("monto iva no recuperable"),
    common: col("iva uso comun"),
    total: col("monto total"),
  }
  const missing = (["type", "rut", "folio", "date", "net", "vat", "total"] as const).filter((k) => c[k] < 0)
  if (missing.length) throw new RcvError("No parece el detalle del Registro de Compras y Ventas. En sii.cl entra al registro, elige el mes y usa Descargar Detalles.")
  const docs: ParsedDoc[] = []
  let skipped = 0
  for (const r of sheet.slice(1)) {
    if (r.every((x) => !x.trim())) continue
    const folio = r[c.folio]?.trim() ?? ""
    const type = Number(r[c.type])
    // Un documento con dos impuestos adicionales trae una segunda línea sin folio: su monto ya está en el total.
    if (!/^\d{1,10}$/.test(folio) || !Number(folio)) {
      skipped++
      continue
    }
    if (!DOC_TYPES[type]) {
      skipped++
      continue
    }
    const party = parseRut(r[c.rut])
    const f = { net: money(r[c.net]), exempt: c.exempt < 0 ? 0 : money(r[c.exempt]), vat: money(r[c.vat]), vatLost: c.lost < 0 ? 0 : money(r[c.lost]), total: money(r[c.total]) }
    const name = r[c.name]?.trim().slice(0, 100) || null
    docs.push({
      type,
      folio: String(Number(folio)),
      issuerRut: buyer >= 0 ? party : null,
      issuerName: buyer >= 0 ? name : null,
      receiverRut: buyer >= 0 ? null : party,
      receiverName: buyer >= 0 ? null : name,
      date: day(r[c.date]),
      dueDate: null,
      ...f,
      // Lo que falta para el total son los impuestos adicionales (o la retención, si es negativo).
      otherTax: f.total - f.net - f.exempt - f.vat - f.vatLost,
      refType: null,
      refFolio: null,
      items: [],
      notes: c.common >= 0 && money(r[c.common]) ? ["Trae IVA de uso común: qué parte se descuenta lo calcula tu contador."] : [],
    })
  }
  const m = /_(\d{7,8}-?[\dkK])_(\d{4})-?(\d{2})/.exec(fileName)
  const month = m && Number(m[3]) >= 1 && Number(m[3]) <= 12 ? `${m[2]}-${m[3]}` : null
  return { direction: buyer >= 0 ? "PURCHASE" : "SALE", period: month, rut: m ? parseRut(m[1]) : null, docs, skipped }
}
