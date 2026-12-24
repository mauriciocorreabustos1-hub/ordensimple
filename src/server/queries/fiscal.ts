import "server-only"
import { db } from "@/lib/db"
import { startOfMonth, toMonthKey, zonedTimeToUtc } from "@/lib/dates"
import { productCodes } from "@/lib/barcodes"
import { candidatesFor, checkDocument, DOC_TYPES, fiscalTotals, isCreditNote, isDebitNote, isVerified, lineCosts, matchProduct, plain, signOf, similarity, surePairs, vatCredit, withVat, type LinkRow } from "@/lib/fiscal"

export const PURCHASE_DAYS = 7
export const SALE_DAYS = 3
const DAY = 86_400_000

export function monthBounds(month: string, timezone: string) {
  const [y, m] = month.split("-").map(Number)
  const from = zonedTimeToUtc(y, m, 1, timezone)
  return { from, to: startOfMonth(from, timezone, 1) }
}

export type LinkOption = LinkRow & { kind: "expense" | "payable" | "sale"; text: string }

/** Lo ya anotado que podría corresponder a un documento y que todavía no tiene uno. */
export async function openRecords(businessId: string, direction: string, from: Date, to: Date, client: Pick<typeof db, "sale" | "expense" | "payable"> = db): Promise<LinkOption[]> {
  if (direction === "SALE") {
    const sales = await client.sale.findMany({
      where: { businessId, date: { gte: from, lt: to }, returnOfId: null, taxDocuments: { none: {} } },
      select: { id: true, total: true, date: true, customer: { select: { name: true } } },
      take: 20_000,
    })
    return sales.map((s) => ({ kind: "sale", id: s.id, amount: s.total, date: s.date, text: s.customer?.name ?? "Venta" }))
  }
  const range = { gte: from, lt: to }
  const [expenses, payables] = await Promise.all([
    client.expense.findMany({ where: { businessId, date: range, payableId: null, taxDocuments: { none: {} } }, select: { id: true, amount: true, date: true, description: true, supplierId: true }, take: 10_000 }),
    client.payable.findMany({
      where: { businessId, taxDocuments: { none: {} }, OR: [{ invoiceDate: range }, { invoiceDate: null, createdAt: range }] },
      select: { id: true, amount: true, invoiceDate: true, createdAt: true, description: true, supplierId: true, expenseId: true },
      take: 10_000,
    }),
  ])
  // Un pago pendiente que ya se pagó también está como gasto: se ofrece una sola vez.
  const paid = new Set(payables.map((p) => p.expenseId))
  return [
    ...payables.map((p) => ({ kind: "payable" as const, id: p.id, amount: p.amount, date: p.invoiceDate ?? p.createdAt, text: p.description, supplierId: p.supplierId })),
    ...expenses.filter((e) => !paid.has(e.id)).map((e) => ({ kind: "expense" as const, id: e.id, amount: e.amount, date: e.date, text: e.description, supplierId: e.supplierId })),
  ]
}

export const isLinked = (d: { expenseId: string | null; payableId: string | null; saleId: string | null }) => Boolean(d.expenseId || d.payableId || d.saleId)

type PaymentSource = { type: number | null; direction: string; adjusted: boolean; expenseId: string | null; payable: { amount: number; paidAmount: number; dueDate: Date; paidAt: Date | null } | null }
export type Payment = { state: "pagada" | "parcial" | "pendiente" | "vencida"; text: string; owed: number; dueDate: Date | null }
/** Cómo va el pago de una compra. Null si no se anotó o si no se paga (una nota de crédito). */
export function paymentOf(d: PaymentSource, now = new Date()): Payment | null {
  if (d.direction !== "PURCHASE" || d.adjusted || isCreditNote(d.type)) return null
  if (d.payable && !d.payable.paidAt) {
    const { amount, paidAmount, dueDate } = d.payable
    const late = dueDate.getTime() < now.getTime() - DAY / 2
    return { state: late ? "vencida" : paidAmount ? "parcial" : "pendiente", text: `${late ? "Vencida" : "Por pagar"}${paidAmount ? ", con abonos" : ""}`, owed: amount - paidAmount, dueDate }
  }
  return d.payable || d.expenseId ? { state: "pagada", text: "Pagada", owed: 0, dueDate: null } : null
}

/** Todos los documentos del mes tributario con su revisión. */
export async function monthDocuments(businessId: string, month: string, timezone: string) {
  const docs = await db.taxDocument.findMany({
    where: { businessId, period: month },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    include: { items: { select: { amount: true, exempt: true } }, supplier: { select: { name: true } }, payable: { select: { amount: true, paidAmount: true, dueDate: true, paidAt: true } } },
  })
  return docs.map((raw) => {
    const d = withVat(raw)
    const issued = d.date ? toMonthKey(d.date, timezone) : null
    return { ...d, check: checkDocument(d), linked: isLinked(d), verified: isVerified(d), issued, credit: d.direction === "PURCHASE" ? vatCredit(raw, issued) : null, payment: paymentOf(d) }
  })
}
export type FiscalRow = Awaited<ReturnType<typeof monthDocuments>>[number]

export async function getFiscalMonth(businessId: string, month: string, timezone: string) {
  const { from, to } = monthBounds(month, timezone)
  const [docs, receipts, sales, expenses, payables, unstocked, elsewhere] = await Promise.all([
    monthDocuments(businessId, month, timezone),
    db.fiscalMonth.findUnique({ where: { businessId_month: { businessId, month } } }),
    db.sale.aggregate({ where: { businessId, date: { gte: from, lt: to } }, _sum: { total: true }, _count: true }),
    db.expense.findMany({ where: { businessId, date: { gte: from, lt: to }, hasInvoice: true, taxDocuments: { none: {} }, NOT: { payable: { taxDocuments: { some: {} } } } }, select: { amount: true, date: true, supplierId: true } }),
    // Al pagar una factura por partes, sus gastos llevan la fecha de la factura: ya tienen su documento.
    db.payable.findMany({ where: { businessId, invoiceDate: { gte: from, lt: to }, taxDocuments: { some: {} } }, select: { invoiceDate: true, supplierId: true } }),
    unstockedDocuments(businessId, month),
    db.taxDocument.groupBy({ by: ["period"], where: { businessId, direction: "PURCHASE", status: { not: "DISCARDED" }, date: { gte: from, lt: to }, period: { not: month } }, _count: true, orderBy: { period: "asc" } }),
  ])
  const active = docs.filter((d) => d.status !== "DISCARDED")
  // Lo que no se pudo leer no suma: sería un total inventado.
  const readable = active.filter((d) => d.check.level !== "baja")
  const covered = new Set(payables.map((p) => `${p.supplierId}:${p.invoiceDate!.getTime()}`))
  const loose = expenses.filter((e) => !covered.has(`${e.supplierId}:${e.date.getTime()}`))
  const rcv = { PURCHASE: active.some((d) => d.direction === "PURCHASE" && d.inRcv), SALE: active.some((d) => d.direction === "SALE" && d.inRcv) }
  return {
    docs,
    totals: fiscalTotals(readable, receipts?.receipts ?? 0, receipts?.receiptsExempt ?? 0),
    unread: active.length - readable.length,
    receipts: { receipts: receipts?.receipts ?? 0, receiptsExempt: receipts?.receiptsExempt ?? 0 },
    recordedSales: { total: sales._sum.total ?? 0, count: sales._count },
    looseExpenses: { count: loose.length, total: loose.reduce((s, e) => s + e.amount, 0) },
    rcv,
    /** Compras aprobadas con productos que no se ven entrando al inventario. */
    unstocked,
    /** Compras emitidas este mes que se declaran en otro. */
    elsewhere: elsewhere.map((e) => ({ period: e.period, count: e._count })),
    /** IVA de compras que todavía no respalda ni el XML ni el registro del SII. */
    toConfirm: readable.reduce((s, d) => s + (d.credit?.state === "revisar" && DOC_TYPES[d.type!]?.credit ? signOf(d.type) * d.vat : 0), 0),
    owed: active.reduce((s, d) => s + (d.payment?.owed ?? 0), 0),
    /** Están en OrdenFiscal, pero no en el registro del SII que se subió. Las boletas no salen una a una. */
    notInRcv: active.filter((d) => !d.inRcv && rcv[d.direction as "PURCHASE" | "SALE"] && d.type !== 39 && d.type !== 41).map((d) => d.id),
  }
}
/** Compras aprobadas cuyos productos no se sumaron desde la factura ni aparecen entrando al stock por esas fechas. */
async function unstockedDocuments(businessId: string, month: string) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT d."id" FROM "tax_document" d
    JOIN "tax_document_item" i ON i."documentId" = d."id" AND i."appliedAt" IS NULL
    JOIN "product" p ON p."id" = i."productId" AND p."trackStock"
    WHERE d."businessId" = ${businessId} AND d."period" = ${month} AND d."direction" = 'PURCHASE' AND d."status" = 'APPROVED' AND d."type" IN (30, 32, 33, 34, 35, 38, 39, 41, 45, 46)
      AND NOT EXISTS (
        SELECT 1 FROM "inventory_movement" m
        WHERE m."businessId" = d."businessId" AND m."productId" = p."id" AND m."type" = 'IN'
          AND m."createdAt" >= d."date" - INTERVAL '7 days' AND m."createdAt" < d."date" + INTERVAL '45 days' AND m."quantity" >= i."quantity" * i."factor" - 0.001
      )`
  return rows.map((r) => r.id)
}

export type PriceEntry = { documentId: string; folio: string | null; date: Date; unitCost: number }
export type PriceHistory = { key: string; productId: string | null; name: string; entries: PriceEntry[] }
/** Cuánto ha costado cada producto de un proveedor, factura por factura (lo más nuevo primero). Con impuestos y por unidad. */
export async function purchasePrices(businessId: string, supplier: { id?: string; rut?: string | null }, exclude?: string): Promise<PriceHistory[]> {
  const who = [...(supplier.id ? [{ supplierId: supplier.id }] : []), ...(supplier.rut ? [{ partyRut: supplier.rut }] : [])]
  if (!who.length) return []
  const docs = await db.taxDocument.findMany({
    where: { businessId, direction: "PURCHASE", status: "APPROVED", OR: who, date: { not: null }, type: { notIn: [55, 56, 60, 61] }, items: { some: {} }, ...(exclude ? { id: { not: exclude } } : {}) },
    orderBy: { date: "desc" },
    take: 150,
    include: { items: { orderBy: { line: "asc" }, include: { product: { select: { name: true } } } } },
  })
  const byKey = new Map<string, PriceHistory>()
  for (const d of docs) {
    const costs = lineCosts(d, d.items)
    for (const [n, i] of d.items.entries()) {
      const units = i.quantity * i.factor
      const unitCost = units > 0 ? Math.round(costs[n] / units) : 0
      if (!unitCost) continue
      const key = i.productId ?? plain(i.description)
      const h = byKey.get(key) ?? { key, productId: i.productId, name: i.product?.name ?? i.description, entries: [] }
      if (!byKey.has(key)) byKey.set(key, h)
      if (!h.entries.some((e) => e.documentId === d.id)) h.entries.push({ documentId: d.id, folio: d.folio, date: d.date!, unitCost })
    }
  }
  return [...byKey.values()]
}

export type FiscalMonthData = Awaited<ReturnType<typeof getFiscalMonth>>

/** Parejas seguras del mes entre documentos sin vincular y lo anotado en el negocio. */
export async function findPairs(businessId: string, month: string, timezone: string) {
  const { from, to } = monthBounds(month, timezone)
  const docs = (await monthDocuments(businessId, month, timezone)).filter((d) => d.status !== "DISCARDED" && !d.linked && !isCreditNote(d.type) && !d.check.issues.some((i) => i.blocks) && d.date)
  if (!docs.length) return []
  // La factura puede ser de un mes anterior al del registro.
  const first = Math.min(from.getTime(), ...docs.map((d) => d.date!.getTime()))
  const run = async (direction: string, days: number) => {
    const list = docs.filter((d) => d.direction === direction)
    return list.length ? surePairs(list, await openRecords(businessId, direction, new Date(first - days * DAY), new Date(to.getTime() + days * DAY)), days) : []
  }
  const [purchases, sales] = await Promise.all([run("PURCHASE", PURCHASE_DAYS), run("SALE", SALE_DAYS)])
  return [...purchases, ...sales]
}

const PRODUCT = { id: true, name: true, sku: true, barcodes: true, cost: true, stock: true, trackStock: true, saleUnit: true, _count: { select: { comboItems: true } } } as const

/** Un documento con todo lo que hace falta para decidir: sugerencias de proveedor, productos y lo ya anotado. */
export async function getFiscalDocument(businessId: string, id: string, timezone: string) {
  const raw = await db.taxDocument.findFirst({
    where: { id, businessId },
    include: {
      items: { orderBy: { line: "asc" } },
      supplier: { select: { id: true, name: true } },
      expense: { select: { id: true, description: true, amount: true, date: true } },
      payable: { select: { id: true, description: true, amount: true, paidAmount: true, dueDate: true, paidAt: true, payments: { select: { id: true, amount: true, paidAt: true, date: true }, orderBy: { createdAt: "asc" } } } },
      sale: { select: { id: true, total: true, date: true } },
      file: { select: { name: true, type: true, size: true } },
    },
  })
  if (!raw) return null
  const doc = withVat(raw)
  const issued = doc.date ? toMonthKey(doc.date, timezone) : null
  const check = checkDocument(doc)
  const purchase = doc.direction === "PURCHASE"
  const credit = isCreditNote(doc.type)
  const note = credit || isDebitNote(doc.type)
  const at = doc.date?.getTime()
  const days = purchase ? PURCHASE_DAYS : SALE_DAYS
  const open = !isLinked(doc) && doc.status !== "DISCARDED"
  const samePerson = { businessId, direction: doc.direction, partyRut: doc.partyRut, status: { not: "DISCARDED" }, id: { not: doc.id } }
  const [suppliers, products, before, records, referenced, notes, twins, prices, arrivals] = await Promise.all([
    purchase ? db.supplier.findMany({ where: { businessId }, select: { id: true, name: true, taxId: true }, orderBy: { name: "asc" } }) : [],
    purchase ? db.product.findMany({ where: { businessId, isService: false, active: true }, select: PRODUCT, orderBy: { name: "asc" } }) : [],
    purchase && doc.partyRut
      ? db.taxDocumentItem.findMany({
          where: { productId: { not: null }, document: { businessId, partyRut: doc.partyRut, status: "APPROVED" } },
          orderBy: { document: { approvedAt: "desc" } },
          select: { code: true, description: true, productId: true, factor: true },
          take: 500,
        })
      : [],
    open && at && (purchase || !credit) ? openRecords(businessId, doc.direction, new Date(at - days * DAY), new Date(at + days * DAY + 1)) : [],
    note && doc.refFolio && doc.partyRut
      ? db.taxDocument.findFirst({
          where: { ...samePerson, folio: doc.refFolio, ...(doc.refType ? { type: doc.refType } : {}) },
          select: { id: true, type: true, folio: true, total: true, payable: { select: { id: true, amount: true, paidAmount: true, paidAt: true } } },
        })
      : null,
    !note && doc.folio && doc.partyRut
      ? db.taxDocument.findMany({ where: { ...samePerson, refFolio: doc.folio, type: { in: [55, 56, 60, 61] }, OR: [{ refType: null }, { refType: doc.type }] }, select: { id: true, type: true, folio: true, total: true }, take: 20 })
      : [],
    // El mismo total, del mismo RUT y por los mismos días, con otro número: puede ser la misma factura mal leída.
    at && doc.partyRut && doc.total
      ? db.taxDocument.findMany({ where: { ...samePerson, total: doc.total, date: { gte: new Date(at - 3 * DAY), lte: new Date(at + 3 * DAY) } }, select: { id: true, type: true, folio: true, date: true }, take: 3 })
      : [],
    purchase ? purchasePrices(businessId, { rut: doc.partyRut, id: doc.supplierId ?? undefined }, doc.id) : [],
    purchase && !credit && at && doc.status === "REVIEW"
      ? db.inventoryMovement.groupBy({
          by: ["productId"],
          where: { businessId, type: "IN", createdAt: { gte: new Date(at - 7 * DAY), lt: new Date(at + 45 * DAY) } },
          _sum: { quantity: true },
          _max: { createdAt: true },
        })
      : [],
  ])
  const list = products.filter((p) => !p._count.comboItems).map((p) => ({ id: p.id, name: p.name, codes: productCodes(p), cost: p.cost, stock: p.stock, trackStock: p.trackStock, saleUnit: p.saleUnit as string }))
  const known = before.map((k) => ({ ...k, productId: k.productId! }))
  const costs = lineCosts(doc, doc.items)
  const items = doc.items.map((i, n) => ({ ...i, lineCost: costs[n], match: i.productId || i.appliedAt ? null : matchProduct(i, list, known) }))
  const byName = suppliers.map((s) => ({ s, score: similarity(s.name, doc.partyName ?? "") })).sort((a, b) => b.score - a.score)[0]
  const suggested = doc.supplier ?? suppliers.find((s) => doc.partyRut && s.taxId === doc.partyRut) ?? (byName && byName.score >= 0.6 && !byName.s.taxId ? byName.s : null)
  const owes = purchase && referenced?.payable && !referenced.payable.paidAt ? referenced.payable.amount - referenced.payable.paidAmount : 0
  const last = new Map(prices.map((p) => [p.key, { cost: p.entries[0].unitCost, date: p.entries[0].date }]))
  return {
    doc,
    /** Lo que trae el documento, sin aplicar la decisión sobre su IVA. */
    figures: { net: raw.net, exempt: raw.exempt, vat: raw.vat, otherTax: raw.otherTax },
    issued,
    verified: isVerified(doc),
    credit: purchase ? vatCredit(raw, issued) : null,
    payment: paymentOf(doc),
    referenced,
    /** Es una nota y no está la factura que corrige. */
    orphanNote: note && !referenced,
    notes,
    twins,
    /** Lo que ya entró al stock por esas fechas, para no sumarlo dos veces. */
    arrivals: arrivals.map((a) => ({ productId: a.productId, quantity: a._sum.quantity ?? 0, date: a._max.createdAt! })),
    lastPrices: [...last].map(([key, v]) => ({ key, ...v })),
    check,
    items,
    products: list,
    suppliers,
    suggestedSupplierId: suggested?.id ?? null,
    // Una nota de crédito quedó anotada en negativo.
    options: candidatesFor({ ...doc, total: signOf(doc.type) * doc.total }, records, days).slice(0, 5),
    /** La nota se puede restar (o sumar, si es de débito) a lo que todavía se debe de su factura. */
    discount: referenced?.payable && owes && (!credit || owes >= doc.total) ? { payableId: referenced.payable.id, debt: owes } : null,
    sign: signOf(doc.type),
  }
}
export type FiscalDetail = NonNullable<Awaited<ReturnType<typeof getFiscalDocument>>>
