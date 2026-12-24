import "server-only"
import { createHash } from "node:crypto"
import { gunzipSync } from "node:zlib"
import { db } from "@/lib/db"
import { toMonthKey, zonedTimeToUtc } from "@/lib/dates"
import { parseDteXml, parseStamp } from "@/lib/dte"
import { DOC_TYPES, docKey, orient, SOURCE_RANK, splitTotal, type FiscalSource, type Oriented, type ParsedDoc } from "@/lib/fiscal"
import { canUseFeature } from "@/lib/plans"
import { parseInvoiceText } from "@/lib/pdf-invoice"
import { parseRcv, RcvError } from "@/lib/rcv"
import { formatRut, parseRut } from "@/lib/rut"
import { XmlError, xmlText } from "@/lib/xml"
import { aiConfigured, FiscalAiError, readWithAi } from "@/server/fiscal-ai"
import { allowAttempt } from "@/server/rate-limit"
import { sealBytes } from "@/server/secret-box"
import type { BusinessContext } from "@/server/session"
import { readCsv, SpreadsheetError } from "@/server/spreadsheet"

export const FISCAL_MAX_BYTES = 4 * 1024 * 1024
/** Una factura trae unos pocos miles de letras. */
const PDF_TEXT_MAX = 60_000
export const FILE_KEY = "documentos-tributarios"
const AI_PER_DAY = 60
const FILES_PER_HOUR = 300

/** Un problema del archivo que se le explica a la persona tal cual. */
export class FiscalError extends Error {}

/** OrdenFiscal es para negocios chilenos con plan Pro. */
export const fiscalOpen = (ctx: BusinessContext) => ctx.business.country === "CL" && canUseFeature(ctx.business.plan, "suppliers")

export async function fiscalSettings(businessId: string) {
  const s = await db.businessSettings.findUnique({ where: { businessId }, select: { taxId: true, fiscalAi: true } })
  return { rut: parseRut(s?.taxId), aiAccepted: s?.fiscalAi ?? false, aiReady: aiConfigured() }
}

export const noonOf = (key: string, timezone: string) => {
  const [y, m, d] = key.split("-").map(Number)
  return zonedTimeToUtc(y, m, d, timezone, 12)
}

type Incoming = Oriented & { doc: ParsedDoc; stamped?: boolean }
export type ImportOutcome = { created: number; updated: number; duplicates: number; skipped: number; foreign: number; id?: string; warning?: string }

const itemData = (items: ParsedDoc["items"]) => items.map((i, line) => ({ ...i, line }))

/**
 * Guarda los documentos sin repetir ninguno: el mismo RUT, tipo y folio es el mismo documento aunque llegue por el XML,
 * por el registro del SII o por una foto. Lo aprobado no se toca; lo que está por revisar mejora si llega una fuente mejor.
 */
async function saveDocs(ctx: BusinessContext, incoming: Incoming[], source: FiscalSource, opts: { period?: string | null; fileId?: string; fallbackKey?: string }) {
  const out = { created: 0, updated: 0, duplicates: 0, id: undefined as string | undefined }
  const { businessId, timezone } = ctx
  const byKey = new Map<string, Incoming>()
  for (const i of incoming) {
    const key = docKey(i.direction, i.partyRut, i.doc.type, i.doc.folio) ?? opts.fallbackKey
    if (!key) continue
    if (byKey.has(key)) out.duplicates++
    else byKey.set(key, i)
  }
  const keys = [...byKey.keys()]
  // El timbre no trae el nombre de quien emite: se toma de otro documento suyo.
  const nameless = [...byKey.values()].flatMap((i) => (i.partyRut && !i.partyName ? [i.partyRut] : []))
  const [existing, suppliers, named] = await Promise.all([
    db.taxDocument.findMany({
      where: { businessId, key: { in: keys } },
      select: { id: true, key: true, status: true, source: true, inRcv: true, rcvTotal: true, period: true, total: true, vat: true, vatLost: true, fileId: true, _count: { select: { items: true } } },
    }),
    db.supplier.findMany({ where: { businessId, taxId: { not: null } }, select: { id: true, taxId: true } }),
    nameless.length ? db.taxDocument.findMany({ where: { businessId, partyRut: { in: nameless }, partyName: { not: null } }, distinct: ["partyRut"], select: { partyRut: true, partyName: true } }) : [],
  ])
  const nameOf = new Map(named.map((n) => [n.partyRut, n.partyName]))
  const found = new Map(existing.map((e) => [e.key, e]))
  const supplierOf = new Map(suppliers.map((s) => [s.taxId, s.id]))
  const now = new Date()

  const rows = keys.map((key) => {
    const { doc: d, direction, partyRut, partyName, stamped = false } = byKey.get(key)!
    const date = d.date ? noonOf(d.date, timezone) : null
    const figures = {
      source,
      type: d.type,
      folio: d.folio,
      partyRut,
      partyName: partyName ?? nameOf.get(partyRut) ?? null,
      date,
      dueDate: d.dueDate ? noonOf(d.dueDate, timezone) : null,
      net: d.net,
      exempt: d.exempt,
      vat: d.vat,
      vatLost: d.vatLost,
      otherTax: d.otherTax,
      total: d.total,
      refType: d.refType,
      refFolio: d.refFolio,
      notes: d.notes,
      stamped,
      supplierId: direction === "PURCHASE" ? (supplierOf.get(partyRut) ?? null) : null,
    }
    const rcv = source === "rcv" ? { inRcv: true, rcvTotal: d.total } : {}
    return { key, direction, d, figures, rcv, period: opts.period ?? toMonthKey(date ?? now, timezone) }
  })

  const fresh = rows.filter((r) => !found.has(r.key))
  if (fresh.length) {
    const made = await db.taxDocument.createManyAndReturn({
      data: fresh.map((r) => ({ businessId, key: r.key, direction: r.direction, period: r.period, fileId: opts.fileId, createdById: ctx.user.id, ...r.figures, ...r.rcv })),
      // Dos subidas a la vez del mismo archivo: la segunda no repite nada.
      skipDuplicates: true,
      select: { id: true, key: true },
    })
    const items = new Map(fresh.map((r) => [r.key, r.d.items]))
    const data = made.flatMap((m) => itemData(items.get(m.key) ?? []).map((i) => ({ ...i, documentId: m.id })))
    if (data.length) await db.taxDocumentItem.createMany({ data })
    out.created = made.length
    out.duplicates += fresh.length - made.length
    out.id = made[0]?.id
  }

  for (const r of rows) {
    const e = found.get(r.key)
    if (!e) continue
    out.id ??= e.id
    const better = SOURCE_RANK[source] > SOURCE_RANK[e.source as FiscalSource] && e.status === "REVIEW"
    const rcvNews = source === "rcv" && (!e.inRcv || e.rcvTotal !== r.d.total || (opts.period && e.period !== opts.period))
    // Cuánto IVA se recupera solo lo dice el registro del SII: se respeta aunque el XML llegue antes o después.
    const lost = source === "rcv" ? r.d.vatLost : e.inRcv ? e.vatLost : 0
    const split = lost && e.status === "REVIEW" && r.d.vat + r.d.vatLost === e.vat + e.vatLost && r.d.total === e.total ? { vat: e.vat + e.vatLost - lost, vatLost: lost } : null
    const splitNews = Boolean(split && split.vatLost !== e.vatLost)
    const addItems = r.d.items.length > 0 && (better || !e._count.items)
    const addFile = Boolean(opts.fileId) && !e.fileId
    if (!better && !rcvNews && !splitNews && !addItems && !addFile) {
      out.duplicates++
      continue
    }
    await db.$transaction(async (tx) => {
      // Se vuelve a mirar el estado al guardar: si alguien lo aprobó recién, sus cifras no cambian.
      const { count } = better ? await tx.taxDocument.updateMany({ where: { id: e.id, status: "REVIEW" }, data: { ...r.figures, ...split } }) : splitNews ? await tx.taxDocument.updateMany({ where: { id: e.id, status: "REVIEW" }, data: split! }) : { count: 0 }
      await tx.taxDocument.update({
        where: { id: e.id },
        data: { ...r.rcv, ...(source === "rcv" ? { period: r.period } : {}), ...(opts.fileId && ((better && count) || !e.fileId) ? { fileId: opts.fileId } : {}) },
      })
      if (addItems && ((better && count) || !e._count.items)) {
        await tx.taxDocumentItem.deleteMany({ where: { documentId: e.id, appliedAt: null } })
        await tx.taxDocumentItem.createMany({ data: itemData(r.d.items).map((i) => ({ ...i, documentId: e.id })) })
      }
    })
    out.updated++
  }
  return out
}

/** Borra el archivo si ya no lo usa ningún documento. */
export const dropUnusedFile = (businessId: string, id: string) => db.taxFile.deleteMany({ where: { id, businessId, documents: { none: {} } } })

type Kind = { kind: "xml" | "csv" | "gz" } | { kind: "scan"; type: string }
/** Qué es de verdad, por su contenido: la extensión no basta. */
function sniff(buf: Buffer, name: string): Kind {
  const head = buf.subarray(0, 12)
  const latin = head.toString("latin1")
  if (latin.startsWith("%PDF")) return { kind: "scan", type: "application/pdf" }
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: "scan", type: "image/jpeg" }
  if (latin.startsWith("\x89PNG\r\n")) return { kind: "scan", type: "image/png" }
  if (latin.startsWith("RIFF") && latin.slice(8, 12) === "WEBP") return { kind: "scan", type: "image/webp" }
  if (head[0] === 0x1f && head[1] === 0x8b) return { kind: "gz" }
  if (/^(?:ï»¿)?\s*</.test(latin)) return { kind: "xml" }
  if (latin.startsWith("PK")) throw new FiscalError("Sube el archivo tal como lo descargaste del SII (.csv), sin abrirlo ni guardarlo en Excel. Si es un .zip, descomprímelo.")
  if (/\.(csv|txt)$/i.test(name)) return { kind: "csv" }
  throw new FiscalError("Sube un XML, el CSV del Registro de Compras y Ventas, un PDF o una foto.")
}

const blank = (): ParsedDoc => ({ type: null, folio: null, issuerRut: null, issuerName: null, receiverRut: null, receiverName: null, date: null, dueDate: null, net: 0, exempt: 0, vat: 0, vatLost: 0, otherTax: 0, total: 0, refType: null, refFolio: null, items: [], notes: [] })

/** Junta lo leído con IA y el timbre: el timbre lo generó quien emitió, así que manda en lo que trae. */
function mergeStamp(stamp: ParsedDoc | null, ai: ParsedDoc | null): ParsedDoc {
  if (!stamp) return ai ?? blank()
  const base = { type: stamp.type, folio: stamp.folio, issuerRut: stamp.issuerRut, receiverRut: stamp.receiverRut, date: stamp.date, total: stamp.total }
  if (ai) return { ...ai, ...base, receiverName: ai.receiverName ?? stamp.receiverName }
  if (stamp.type && DOC_TYPES[stamp.type]?.exemptOnly) return { ...stamp, exempt: stamp.total }
  return { ...stamp, ...splitTotal(stamp.total), notes: ["El neto y el IVA se calcularon desde el total del timbre. Si la factura trae exento u otros impuestos, corrígelos."] }
}

export async function importFile(ctx: BusinessContext, name: string, raw: Buffer, stampText?: string | null, pdfText?: string | null): Promise<ImportOutcome> {
  if (!(await allowAttempt(`fiscal:${ctx.businessId}`, FILES_PER_HOUR, 3_600_000))) throw new FiscalError("Subiste muchos archivos seguidos. Espera un momento y sigue.")
  const { rut, aiAccepted } = await fiscalSettings(ctx.businessId)
  if (!rut) throw new FiscalError("Antes de subir documentos, escribe el RUT de tu negocio.")
  let buf = raw
  let kind = sniff(buf, name)
  if (kind.kind === "gz") {
    try {
      buf = gunzipSync(raw, { maxOutputLength: 12 * 1024 * 1024 })
    } catch {
      throw new FiscalError("El archivo comprimido está dañado o es demasiado grande.")
    }
    kind = { kind: "csv" }
  }

  if (kind.kind === "csv") {
    try {
      const file = parseRcv(readCsv(buf), name)
      if (file.rut && file.rut !== rut) throw new FiscalError(`Ese registro es del RUT ${formatRut(file.rut)}, no del de tu negocio.`)
      if (!file.docs.length) throw new FiscalError("El archivo no trae documentos.")
      const incoming = file.docs.map((doc) => ({
        doc,
        direction: file.direction,
        ...(file.direction === "PURCHASE" ? { partyRut: doc.issuerRut, partyName: doc.issuerName } : { partyRut: doc.receiverRut, partyName: doc.receiverName }),
      }))
      const readable = incoming.filter((i) => docKey(i.direction, i.partyRut, i.doc.type, i.doc.folio))
      const saved = await saveDocs(ctx, readable, "rcv", { period: file.period })
      return { ...saved, id: undefined, skipped: file.skipped + incoming.length - readable.length, foreign: 0 }
    } catch (error) {
      if (error instanceof RcvError || error instanceof SpreadsheetError) throw new FiscalError(error.message)
      throw error
    }
  }

  const sha256 = createHash("sha256").update(raw).digest("hex")
  const same = await db.taxFile.findUnique({ where: { businessId_sha256: { businessId: ctx.businessId, sha256 } }, select: { id: true, documents: { select: { id: true }, take: 1 } } })
  if (same?.documents.length) return { created: 0, updated: 0, duplicates: 1, skipped: 0, foreign: 0, id: same.documents[0].id }
  const store = async (type: string) =>
    same?.id ??
    (
      await db.taxFile.upsert({
        where: { businessId_sha256: { businessId: ctx.businessId, sha256 } },
        update: {},
        create: { businessId: ctx.businessId, name: name.replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(-100) || "documento", type, size: raw.length, sha256, data: sealBytes(raw, FILE_KEY) },
        select: { id: true },
      })
    ).id

  if (kind.kind === "xml") {
    let parsed: ReturnType<typeof parseDteXml>
    try {
      parsed = parseDteXml(xmlText(buf))
    } catch (error) {
      if (error instanceof XmlError) throw new FiscalError(error.message)
      if (error instanceof Error && error.message === "TOO_MANY") throw new FiscalError("Ese envío trae más de 200 documentos. Divídelo en varios archivos.")
      throw error
    }
    const mine = parsed.docs.flatMap((doc) => {
      const o = orient(doc, rut)
      return o ? [{ doc, ...o }] : []
    })
    const foreign = parsed.docs.length - mine.length
    if (!mine.length) {
      if (foreign) throw new FiscalError(`Ese documento no es de tu negocio: no lo emitió ni lo recibió el RUT ${formatRut(rut)}.`)
      throw new FiscalError(parsed.skipped ? "Ese XML no trae facturas, boletas ni notas (las guías de despacho no se registran aquí)." : "Ese XML no es un documento tributario del SII.")
    }
    const readable = mine.filter((i) => docKey(i.direction, i.partyRut, i.doc.type, i.doc.folio))
    if (!readable.length) throw new FiscalError("Al XML le falta el folio o el RUT de quien lo emitió.")
    const fileId = await store("application/xml")
    const saved = await saveDocs(ctx, readable, "xml", { fileId })
    await dropUnusedFile(ctx.businessId, fileId)
    return { ...saved, id: parsed.docs.length === 1 ? saved.id : undefined, skipped: parsed.skipped + mine.length - readable.length, foreign }
  }

  const type = (kind as { type: string }).type
  const stamp = stampText ? parseStamp(stampText.slice(0, 5000)) : null
  // El timbre manda; el texto del PDF agrega lo que el timbre no trae.
  const text = type === "application/pdf" && pdfText ? parseInvoiceText(pdfText.slice(0, PDF_TEXT_MAX), rut, stamp) : null
  let ai: ParsedDoc | null = null
  let warning: string | undefined
  // Un PDF que ya se leyó completo y cuadra no necesita IA: no se envía ni se paga.
  const complete = Boolean(text?.type && text.folio && text.issuerRut && text.date && text.items.length)
  if (aiConfigured() && aiAccepted && !complete) {
    if (!(await allowAttempt(`fiscal-ia:${ctx.businessId}`, AI_PER_DAY, 86_400_000))) warning = `Llegaste a las ${AI_PER_DAY} lecturas automáticas de hoy. Completa este a mano o súbelo mañana.`
    else {
      try {
        ai = await readWithAi({ type, data: raw })
      } catch (error) {
        if (!(error instanceof FiscalAiError)) throw error
        warning = error.message
      }
    }
  } else if (!stamp && !text) warning = "Guardamos el archivo. Completa los datos mirando el documento."
  const doc = !ai && text ? text : mergeStamp(stamp, ai)
  const o = orient(doc, rut)
  if (!o && stamp?.receiverRut) throw new FiscalError(`Ese documento está a nombre del RUT ${formatRut(stamp.receiverRut)}, no del de tu negocio.`)
  // En una imagen el RUT de quien compra puede faltar o leerse mal: se toma como compra y se avisa.
  if (!o && doc.receiverRut) doc.notes = [...doc.notes, `Se leyó a nombre del RUT ${formatRut(doc.receiverRut)}, que no es el de tu negocio. Compruébalo.`]
  const oriented: Oriented = o ?? { direction: "PURCHASE", partyRut: doc.issuerRut, partyName: doc.issuerName }
  const fileId = await store(type)
  const saved = await saveDocs(ctx, [{ doc, ...oriented, stamped: Boolean(stamp) }], ai ? "ia" : stamp ? "timbre" : text ? "pdf" : "manual", { fileId, fallbackKey: `ARCHIVO:${sha256}` })
  await dropUnusedFile(ctx.businessId, fileId)
  return { ...saved, skipped: 0, foreign: 0, warning }
}
