import "server-only"
import { db } from "@/lib/db"
import { startOfMonth, zonedTimeToUtc } from "@/lib/dates"
import { productCodes } from "@/lib/barcodes"
import { candidatesFor, checkDocument, fiscalTotals, isCreditNote, lineCosts, matchProduct, signOf, similarity, surePairs, type LinkRow } from "@/lib/fiscal"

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
export async function openRecords(businessId: string, direction: string, from: Date, to: Date): Promise<LinkOption[]> {
  if (direction === "SALE") {
    const sales = await db.sale.findMany({
      where: { businessId, date: { gte: from, lt: to }, returnOfId: null, taxDocuments: { none: {} } },
      select: { id: true, total: true, date: true, customer: { select: { name: true } } },
      take: 20_000,
    })
    return sales.map((s) => ({ kind: "sale", id: s.id, amount: s.total, date: s.date, text: s.customer?.name ?? "Venta" }))
  }
  const range = { gte: from, lt: to }
  const [expenses, payables] = await Promise.all([
    db.expense.findMany({ where: { businessId, date: range, taxDocuments: { none: {} } }, select: { id: true, amount: true, date: true, description: true, supplierId: true }, take: 10_000 }),
    db.payable.findMany({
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

/** Todos los documentos del mes con su revisión. */
export async function monthDocuments(businessId: string, month: string) {
  const docs = await db.taxDocument.findMany({
    where: { businessId, period: month },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    include: { items: { select: { amount: true, exempt: true } }, supplier: { select: { name: true } } },
  })
  return docs.map((d) => ({ ...d, check: checkDocument(d), linked: isLinked(d) }))
}
export type FiscalRow = Awaited<ReturnType<typeof monthDocuments>>[number]

export async function getFiscalMonth(businessId: string, month: string, timezone: string) {
  const { from, to } = monthBounds(month, timezone)
  const [docs, receipts, sales, expenses, payables] = await Promise.all([
    monthDocuments(businessId, month),
    db.fiscalMonth.findUnique({ where: { businessId_month: { businessId, month } } }),
    db.sale.aggregate({ where: { businessId, date: { gte: from, lt: to } }, _sum: { total: true }, _count: true }),
    db.expense.findMany({ where: { businessId, date: { gte: from, lt: to }, hasInvoice: true, taxDocuments: { none: {} } }, select: { amount: true, date: true, supplierId: true } }),
    // Al pagar una factura por partes, sus gastos llevan la fecha de la factura: ya tienen su documento.
    db.payable.findMany({ where: { businessId, invoiceDate: { gte: from, lt: to }, taxDocuments: { some: {} } }, select: { invoiceDate: true, supplierId: true } }),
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
    /** Están en OrdenFiscal, pero no en el registro del SII que se subió. Las boletas no salen una a una. */
    notInRcv: active.filter((d) => !d.inRcv && rcv[d.direction as "PURCHASE" | "SALE"] && d.type !== 39 && d.type !== 41).map((d) => d.id),
  }
}
export type FiscalMonthData = Awaited<ReturnType<typeof getFiscalMonth>>

/** Parejas seguras del mes entre documentos sin vincular y lo anotado en el negocio. */
export async function findPairs(businessId: string, month: string, timezone: string) {
  const { from, to } = monthBounds(month, timezone)
  const docs = (await monthDocuments(businessId, month)).filter((d) => d.status !== "DISCARDED" && !d.linked && !isCreditNote(d.type) && !d.check.issues.some((i) => i.blocks) && d.date)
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
export async function getFiscalDocument(businessId: string, id: string) {
  const doc = await db.taxDocument.findFirst({
    where: { id, businessId },
    include: {
      items: { orderBy: { line: "asc" } },
      supplier: { select: { id: true, name: true } },
      expense: { select: { id: true, description: true, amount: true, date: true } },
      payable: { select: { id: true, description: true, amount: true, paidAmount: true, dueDate: true, paidAt: true } },
      sale: { select: { id: true, total: true, date: true } },
      file: { select: { name: true, type: true, size: true } },
    },
  })
  if (!doc) return null
  const check = checkDocument(doc)
  const purchase = doc.direction === "PURCHASE"
  const credit = isCreditNote(doc.type)
  const at = doc.date?.getTime()
  const days = purchase ? PURCHASE_DAYS : SALE_DAYS
  const open = !isLinked(doc) && doc.status !== "DISCARDED"
  const [suppliers, products, before, records, referenced] = await Promise.all([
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
    credit && purchase && doc.refFolio && doc.partyRut
      ? db.taxDocument.findFirst({
          where: { businessId, direction: "PURCHASE", partyRut: doc.partyRut, folio: doc.refFolio, ...(doc.refType ? { type: doc.refType } : {}) },
          select: { id: true, payable: { select: { id: true, amount: true, paidAmount: true, paidAt: true } } },
        })
      : null,
  ])
  const list = products.filter((p) => !p._count.comboItems).map((p) => ({ id: p.id, name: p.name, codes: productCodes(p), cost: p.cost, stock: p.stock, trackStock: p.trackStock, saleUnit: p.saleUnit as string }))
  const known = before.map((k) => ({ ...k, productId: k.productId! }))
  const costs = lineCosts(doc, doc.items)
  const items = doc.items.map((i, n) => ({ ...i, lineCost: costs[n], match: i.productId || i.appliedAt ? null : matchProduct(i, list, known) }))
  const byName = suppliers.map((s) => ({ s, score: similarity(s.name, doc.partyName ?? "") })).sort((a, b) => b.score - a.score)[0]
  const suggested = doc.supplier ?? suppliers.find((s) => doc.partyRut && s.taxId === doc.partyRut) ?? (byName && byName.score >= 0.6 && !byName.s.taxId ? byName.s : null)
  const debt = referenced?.payable && !referenced.payable.paidAt ? referenced.payable.amount - referenced.payable.paidAmount : 0
  return {
    doc,
    check,
    items,
    products: list,
    suppliers,
    suggestedSupplierId: suggested?.id ?? null,
    // Una nota de crédito quedó anotada en negativo.
    options: candidatesFor({ ...doc, total: signOf(doc.type) * doc.total }, records, days).slice(0, 5),
    /** La nota de crédito se puede restar de lo que todavía se debe de su factura. */
    discount: referenced?.payable && debt >= doc.total ? { payableId: referenced.payable.id, debt } : null,
    sign: signOf(doc.type),
  }
}
export type FiscalDetail = NonNullable<Awaited<ReturnType<typeof getFiscalDocument>>>
