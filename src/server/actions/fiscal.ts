"use server"

import { revalidatePath } from "next/cache"
import { formatMoney } from "@/lib/currency"
import { dateKeyToInstant, formatDate, toDateKey, toMonthKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { checkDocument, DOC_TYPES, docKey, docLabel, expenseFigures, isCreditNote, isDebitNote, lineCosts, signOf, SOURCE_RANK, taxPeriods, candidatesFor, withVat, type FiscalSource } from "@/lib/fiscal"
import { approveSchema, fiscalDocSchema, fiscalItemsSchema, fiscalVatSchema, fiscalSettingsSchema, monthKey, receiptsSchema, type ApproveInput, type FiscalDocInput, type FiscalItemInput } from "@/lib/fiscal-input"
import { formatRut } from "@/lib/rut"
import { idSchema } from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"
import { dropUnusedFile, fiscalOpen, noonOf } from "@/server/fiscal"
import { recordPriceChange } from "@/server/price-history"
import { purchaseCategory } from "@/server/purchases"
import { findPairs, isLinked, openRecords, PURCHASE_DAYS } from "@/server/queries/fiscal"
import { roundStock, type Tx } from "@/server/sale-core"
import { assertCan, requireBusiness, type BusinessContext } from "@/server/session"

const NOT_FOUND = { ok: false as const, message: "Documento no encontrado." }
const CHANGED = "Ese documento ya cambió. Recarga la página."

function gate(ctx: BusinessContext) {
  assertCan(ctx, "suppliers:manage")
  return fiscalOpen(ctx) ? null : { ok: false as const, message: "OrdenFiscal es parte del plan Pro, para negocios de Chile." }
}
const nameOf = (d: { type: number | null; folio: string | null; partyName: string | null }) => `${docLabel(d.type)}${d.folio ? ` N° ${d.folio}` : ""}${d.partyName ? ` de ${d.partyName}` : ""}`

/** El RUT del negocio (para saber qué es compra y qué es venta) y si acepta la lectura con IA. */
export async function saveFiscalSettings(input: { taxId: string; ai?: boolean }): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = fiscalSettingsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    assertCan(ctx, "settings:manage")
    const blocked = gate(ctx)
    if (blocked) return blocked
    const before = await db.businessSettings.findUnique({ where: { businessId: ctx.businessId }, select: { fiscalAi: true } })
    const data = { taxId: formatRut(parsed.data.taxId), ...(parsed.data.ai === undefined ? {} : { fiscalAi: parsed.data.ai }) }
    await db.businessSettings.upsert({ where: { businessId: ctx.businessId }, update: data, create: { businessId: ctx.businessId, ...data } })
    if (parsed.data.ai !== undefined && parsed.data.ai !== (before?.fiscalAi ?? false)) await logActivity(ctx, "ajustes", `${parsed.data.ai ? "Activó" : "Apagó"} la lectura de facturas con IA`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Guardado" }
}

/** El total de boletas del mes: el SII lo entrega solo como resumen. */
export async function saveReceipts(input: { month: string; receipts: number; receiptsExempt: number }): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = receiptsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { month, ...data } = parsed.data
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    await db.fiscalMonth.upsert({ where: { businessId_month: { businessId: ctx.businessId, month } }, update: data, create: { businessId: ctx.businessId, month, ...data } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal")
  return { ok: true, message: "Boletas del mes guardadas" }
}

/** Corrige lo que se leyó de una imagen. Lo que viene del XML o del SII no se edita. */
export async function updateFiscalDocument(id: string, input: FiscalDocInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  const parsed = fiscalDocSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const doc = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!doc) return NOT_FOUND
    if (doc.status !== "REVIEW") return { ok: false, message: "Vuelve a ponerlo en revisión para corregirlo." }
    if (SOURCE_RANK[doc.source as FiscalSource] >= SOURCE_RANK.rcv) return { ok: false, message: "Estas cifras vienen del documento electrónico y no se cambian." }
    if (d.direction === "PURCHASE" && !d.partyRut) return { ok: false, message: "Escribe el RUT del proveedor.", fieldErrors: { partyRut: ["Falta el RUT"] } }
    const key = docKey(d.direction, d.partyRut ?? null, d.type, d.folio)!
    const folio = String(Number(d.folio))
    if (key !== doc.key) {
      const other = await db.taxDocument.findUnique({ where: { businessId_key: { businessId: ctx.businessId, key } }, select: { id: true } })
      if (other) return { ok: false, message: `Ya tienes ese documento: ${docLabel(d.type)} N° ${folio} del mismo RUT. Descarta este.` }
    }
    const date = noonOf(d.date, ctx.timezone)
    const supplier = d.direction === "PURCHASE" ? await db.supplier.findFirst({ where: { businessId: ctx.businessId, taxId: d.partyRut }, select: { id: true } }) : null
    const { count } = await db.taxDocument.updateMany({
      where: { id, businessId: ctx.businessId, status: "REVIEW" },
      data: {
        ...d,
        key,
        folio,
        partyRut: d.partyRut ?? null,
        partyName: d.partyName ?? null,
        date,
        dueDate: d.dueDate ? noonOf(d.dueDate, ctx.timezone) : null,
        // El mes tributario elegido se respeta si sigue dentro de plazo para la fecha corregida.
        ...(doc.inRcv || (doc.date && taxPeriods(toMonthKey(date, ctx.timezone)).includes(doc.period)) ? {} : { period: toMonthKey(date, ctx.timezone) }),
        ...(DOC_TYPES[d.type].credit && d.direction === "PURCHASE" ? {} : { noVat: null }),
        supplierId: supplier?.id ?? null,
        // Una persona ya lo comparó con el papel: los avisos de la lectura automática dejan de aplicar.
        notes: [],
      },
    })
    if (!count) return { ok: false, message: CHANGED }
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return { ok: false, message: "Ya tienes ese documento. Descarta este." }
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal", "layout")
  return { ok: true, message: "Datos corregidos" }
}

/** En qué mes se declara una compra y si se descuenta su IVA. La fecha de emisión no cambia. */
export async function saveFiscalVat(id: string, input: { period: string; noVat: string | null }): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  const parsed = fiscalVatSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { period, noVat } = parsed.data
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const doc = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!doc) return NOT_FOUND
    if (doc.status !== "REVIEW") return { ok: false, message: "Vuelve a ponerlo en revisión para cambiarlo." }
    if (doc.direction !== "PURCHASE" || !doc.date) return { ok: false, message: "Esto se elige en las compras con fecha." }
    if (period !== doc.period) {
      if (doc.inRcv) return { ok: false, message: "El mes lo fija el registro del SII que subiste." }
      if (!taxPeriods(toMonthKey(doc.date, ctx.timezone)).includes(period)) return { ok: false, message: "Solo puede ser el mes de emisión o uno de los dos siguientes." }
    }
    if (noVat && !(doc.type && DOC_TYPES[doc.type]?.credit)) return { ok: false, message: "Ese documento no descuenta IVA." }
    const { count } = await db.taxDocument.updateMany({ where: { id, businessId: ctx.businessId, status: "REVIEW" }, data: { period, noVat } })
    if (!count) return { ok: false, message: CHANGED }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal", "layout")
  return { ok: true, message: "Guardado" }
}

/** Anota los productos de una compra que llegó sin detalle (foto, PDF o registro del SII). El detalle del XML no se cambia. */
export async function saveFiscalItems(id: string, input: FiscalItemInput[]): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  const parsed = fiscalItemsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Revisa que cada producto tenga nombre, cantidad y monto." }
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "tax_document" WHERE "id" = ${id} AND "businessId" = ${ctx.businessId} FOR UPDATE`
      const doc = await tx.taxDocument.findFirst({ where: { id, businessId: ctx.businessId }, select: { status: true, source: true, direction: true, items: { where: { appliedAt: { not: null } }, select: { id: true }, take: 1 } } })
      if (!doc) throw new Stop(NOT_FOUND.message)
      if (doc.status !== "REVIEW") throw new Stop(CHANGED)
      if (doc.source === "xml" || doc.direction !== "PURCHASE") throw new Stop("El detalle de este documento no se cambia.")
      if (doc.items.length) throw new Stop("Sus productos ya se sumaron al inventario. Corrígelos en Inventario.")
      await tx.taxDocumentItem.deleteMany({ where: { documentId: id } })
      await tx.taxDocumentItem.createMany({ data: parsed.data.map((i, n) => ({ ...i, documentId: id, line: n + 1 })) })
      await tx.taxDocument.update({ where: { id }, data: { updatedAt: new Date() } })
    })
  } catch (error) {
    if (error instanceof Stop) return { ok: false, message: error.message }
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal", "layout")
  return { ok: true, message: "Productos guardados" }
}

/** El proveedor elegido, el que tiene ese RUT, el que se llama igual, o uno nuevo. Le deja el RUT si no lo tenía. */
async function supplierFor(tx: Tx, businessId: string, doc: { partyRut: string | null; partyName: string | null }, chosen?: string) {
  const found =
    (chosen ? await tx.supplier.findFirst({ where: { id: chosen, businessId } }) : null) ??
    (doc.partyRut ? await tx.supplier.findFirst({ where: { businessId, taxId: doc.partyRut } }) : null) ??
    (doc.partyName ? await tx.supplier.findFirst({ where: { businessId, taxId: null, name: { equals: doc.partyName, mode: "insensitive" } } }) : null)
  if (!found) return (await tx.supplier.create({ data: { businessId, name: (doc.partyName ?? `Proveedor ${formatRut(doc.partyRut)}`).slice(0, 80), taxId: doc.partyRut } })).id
  if (!found.taxId && doc.partyRut) await tx.supplier.update({ where: { id: found.id }, data: { taxId: doc.partyRut } })
  return found.id
}

type Doc = Parameters<typeof expenseFigures>[0] & { id: string; date: Date | null }
/** Deja un gasto o un pago pendiente ya anotado con los datos de su factura, para que el IVA que descuenta sea el real. */
async function linkRecord(tx: Tx, ctx: BusinessContext, doc: Doc, kind: "expense" | "payable" | "sale", linkId: string, supplierId: string | null) {
  const f = expenseFigures(doc)
  const invoice = ctx.settings.chargesVat ? { hasInvoice: f.hasInvoice, specificTax: f.specificTax } : {}
  const where = { id: linkId, businessId: ctx.businessId, taxDocuments: { none: {} } }
  if (kind === "sale") {
    if (!(await tx.sale.findFirst({ where: { ...where, total: doc.total }, select: { id: true } }))) return false
  } else if (kind === "expense") {
    const e = await tx.expense.findFirst({ where: { ...where, amount: f.amount }, select: { supplierId: true } })
    if (!e) return false
    await tx.expense.update({ where: { id: linkId }, data: { ...invoice, supplierId: e.supplierId ?? supplierId } })
  } else {
    const p = await tx.payable.findFirst({ where: { ...where, amount: f.amount }, select: { supplierId: true, paidAmount: true } })
    if (!p) return false
    // Con abonos ya anotados no se cambia el reparto del IVA.
    await tx.payable.update({ where: { id: linkId }, data: { ...(p.paidAmount ? {} : { ...invoice, invoiceDate: doc.date }), supplierId: p.supplierId ?? supplierId } })
  }
  await tx.taxDocument.update({ where: { id: doc.id }, data: { [`${kind}Id`]: linkId } })
  return true
}

/**
 * Aprueba un documento: anota el gasto (o lo vincula al que ya estaba) y, solo en las líneas que la persona marcó, mueve
 * el stock y cambia el costo. Todo o nada, y una sola vez aunque se toque dos veces.
 */
export async function approveFiscalDocument(id: string, input: ApproveInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  const parsed = approveSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  const today = toDateKey(new Date(), ctx.timezone)
  if (d.mode === "PENDING" && !d.dueDate) return { ok: false, message: "Indica hasta cuándo tienes para pagar.", fieldErrors: { dueDate: ["Falta la fecha"] } }
  if (d.mode === "PAID" && d.paidOn && d.paidOn > today) return { ok: false, message: "La fecha del pago no puede ser futura.", fieldErrors: { paidOn: ["Fecha futura"] } }
  let summary = ""
  let moved = 0
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const defaultCategory = d.mode === "PAID" && !d.categoryId ? await purchaseCategory(ctx.businessId) : null
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "tax_document" WHERE "id" = ${id} AND "businessId" = ${ctx.businessId} FOR UPDATE`
        const raw = await tx.taxDocument.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: { orderBy: { line: "asc" } } } })
        if (!raw) throw new Stop(NOT_FOUND.message)
        const doc = withVat(raw)
        if (doc.status !== "REVIEW") throw new Stop(CHANGED)
        const blocking = checkDocument(doc).issues.find((i) => i.blocks)
        if (blocking) throw new Stop(`${blocking.text} Corrígelo antes de aprobar.`)
        const purchase = doc.direction === "PURCHASE"
        const credit = isCreditNote(doc.type)
        if (!purchase && (d.mode === "PAID" || d.mode === "PENDING" || d.mode === "DISCOUNT" || d.items.length)) throw new Stop("Una venta se vincula a la venta que ya anotaste o solo se archiva.")
        if (credit && d.mode === "PENDING") throw new Stop("Una nota de crédito no es un pago pendiente.")
        summary = nameOf(doc)
        const supplierId = purchase ? await supplierFor(tx, ctx.businessId, doc, d.supplierId) : null
        const f = expenseFigures(doc)
        const invoice = ctx.settings.chargesVat && f.hasInvoice
        const record = {
          businessId: ctx.businessId,
          description: `${docLabel(doc.type)} N° ${doc.folio}`,
          amount: f.amount,
          hasInvoice: invoice,
          specificTax: invoice ? f.specificTax : 0,
          supplierId,
          createdById: ctx.user.id,
        }
        const link: { expenseId?: string; payableId?: string; adjusted?: boolean } = {}
        if (isLinked(doc) && d.mode !== "NONE") throw new Stop(CHANGED)
        if ((d.mode === "PAID" || d.mode === "PENDING") && !d.isNew) {
          const at = doc.date!.getTime()
          const range = PURCHASE_DAYS * 86_400_000
          const records = await openRecords(ctx.businessId, "PURCHASE", new Date(at - range), new Date(at + range + 1), tx)
          if (candidatesFor({ ...doc, supplierId, total: signOf(doc.type) * doc.total }, records, PURCHASE_DAYS).length)
            throw new Stop("Ya hay algo anotado por ese monto y esas fechas. Elige “Ya lo tenía anotado” o confirma que es otra compra.")
        }
        if (d.mode === "PAID") {
          if (d.categoryId && !(await tx.expenseCategory.findFirst({ where: { id: d.categoryId, businessId: ctx.businessId }, select: { id: true } }))) throw new Stop("Categoría no encontrada.")
          const paidAt = d.paidOn ? dateKeyToInstant(d.paidOn, ctx.timezone) : doc.date!
          link.expenseId = (await tx.expense.create({ data: { ...record, date: doc.date!, paidAt, categoryId: d.categoryId ?? defaultCategory } })).id
        } else if (d.mode === "PENDING") {
          link.payableId = (await tx.payable.create({ data: { ...record, dueDate: noonOf(d.dueDate!, ctx.timezone), invoiceDate: doc.date } })).id
        } else if (d.mode === "LINK") {
          if (!d.linkId || !d.linkKind || (d.linkKind === "sale") === purchase) throw new Stop("Elige a qué corresponde.")
          if (!(await linkRecord(tx, ctx, doc, d.linkKind, d.linkId, supplierId))) throw new Stop("Ese registro ya cambió o tiene otro documento. Recarga la página.")
        } else if (d.mode === "DISCOUNT") {
          const p = await tx.payable.findFirst({
            where: { id: d.linkId ?? "", businessId: ctx.businessId, paidAt: null, taxDocuments: { some: { folio: doc.refFolio ?? "", partyRut: doc.partyRut, direction: "PURCHASE" } } },
          })
          if (!p || (!credit && !isDebitNote(doc.type)) || (credit && p.amount - p.paidAmount < doc.total)) throw new Stop("Lo que debes de esa factura cambió. Recarga la página.")
          const amount = p.amount + f.amount
          const done = await tx.payable.updateMany({
            where: { id: p.id, paidAt: null, paidAmount: p.paidAmount, amount: p.amount },
            data: { amount, specificTax: Math.max(0, Math.min(amount, p.specificTax + f.specificTax)), ...(amount === p.paidAmount ? { paidAt: new Date() } : {}) },
          })
          if (!done.count) throw new Stop(CHANGED)
          link.payableId = p.id
          link.adjusted = true
        }

        // Productos: solo lo que la persona marcó, y nunca dos veces la misma línea.
        const costs = lineCosts(doc, doc.items)
        const wanted = new Map(d.items.map((i) => [i.id, i]))
        const ids = [...new Set(d.items.flatMap((i) => i.productId ?? []))].sort()
        if (ids.length) await tx.$queryRaw`SELECT "id" FROM "product" WHERE "id" = ANY(${ids}) AND "businessId" = ${ctx.businessId} ORDER BY "id" FOR UPDATE`
        const products = new Map((await tx.product.findMany({ where: { id: { in: ids }, businessId: ctx.businessId }, include: { _count: { select: { comboItems: true } } } })).map((p) => [p.id, p]))
        for (const [n, item] of doc.items.entries()) {
          const w = wanted.get(item.id)
          if (!w || item.appliedAt) continue
          const p = w.productId ? products.get(w.productId) : null
          if (w.productId && (!p || p._count.comboItems)) throw new Stop(`Revisa el producto elegido en “${item.description}”.`)
          const units = roundStock(item.quantity * w.factor)
          const unitCost = units > 0 ? Math.round(costs[n] / units) : 0
          const stock = Boolean(p?.trackStock && w.stock && units > 0)
          // Una nota de crédito devuelve mercadería: saca stock y no dice nada del costo.
          const newCost = Boolean(p && w.cost && !credit && unitCost > 0)
          if (p && stock && credit && p.stock < units) throw new Stop(`No tienes ${units} de “${p.name}” para devolver. Desmarca el stock o ajústalo en Inventario.`)
          if (p && (stock || newCost)) {
            const cost = newCost ? unitCost : p.cost
            const delta = credit ? -units : units
            await tx.product.update({ where: { id: p.id }, data: { cost, ...(stock ? { stock: { increment: delta } } : {}) } })
            if (newCost) await recordPriceChange(tx, ctx.businessId, p, { cost, price: p.price }, "Compra", { detail: record.description, userId: ctx.user.id })
            if (stock) {
              await tx.inventoryMovement.create({ data: { businessId: ctx.businessId, productId: p.id, type: credit ? "OUT" : "IN", quantity: units, unitCost, reason: record.description, createdById: ctx.user.id } })
              p.stock += delta
              moved++
            }
            // Si el mismo producto viene en otra línea, parte de como quedó.
            p.cost = cost
          }
          await tx.taxDocumentItem.update({ where: { id: item.id }, data: { productId: p?.id ?? null, factor: w.factor, ...(stock || newCost ? { appliedAt: new Date() } : {}) } })
        }
        await tx.taxDocument.update({ where: { id: doc.id }, data: { ...link, supplierId, status: "APPROVED", approvedAt: new Date(), approvedById: ctx.user.id } })
      },
      { timeout: 20_000 },
    )
    await logActivity(ctx, "gastos", `Aprobó ${summary}${moved ? ` y ${moved === 1 ? "movió el stock de 1 producto" : `movió el stock de ${moved} productos`}` : ""}`)
  } catch (error) {
    if (error instanceof Stop) return { ok: false, message: error.message }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  const done = { PAID: "Gasto anotado", PENDING: "Pago pendiente anotado", LINK: "Documento vinculado", DISCOUNT: "Quedó ajustado lo que debes", NONE: "Documento archivado" }[d.mode]
  return { ok: true, message: `${done}${moved ? " y stock al día" : ""}.` }
}

/** Un motivo que se le muestra a la persona y que deshace todo lo de la transacción. */
class Stop extends Error {}

/** Vincula de una vez lo que calza sin dudas (mismo monto, fecha cercana y una sola posibilidad). */
export async function reconcileFiscalMonth(month: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!monthKey.safeParse(month).success) return { ok: false, message: "Mes inválido." }
  let linked = 0
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    for (const { docId, row } of await findPairs(ctx.businessId, month, ctx.timezone)) {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "tax_document" WHERE "id" = ${docId} AND "businessId" = ${ctx.businessId} FOR UPDATE`
        const raw = await tx.taxDocument.findFirst({ where: { id: docId, businessId: ctx.businessId, status: { not: "DISCARDED" }, expenseId: null, payableId: null, saleId: null } })
        if (!raw) return
        const doc = withVat(raw)
        const supplierId = doc.direction === "PURCHASE" ? await supplierFor(tx, ctx.businessId, doc, row.supplierId ?? undefined) : null
        if (!(await linkRecord(tx, ctx, doc, row.kind, row.id, supplierId))) return
        await tx.taxDocument.update({ where: { id: docId }, data: { status: "APPROVED", supplierId, approvedAt: new Date(), approvedById: ctx.user.id } })
        linked++
      })
    }
    if (linked) await logActivity(ctx, "gastos", `Concilió ${linked} ${linked === 1 ? "documento tributario" : "documentos tributarios"} de ${month}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: linked ? `${linked === 1 ? "1 documento vinculado" : `${linked} documentos vinculados`} con lo que ya tenías anotado.` : "No hay parejas seguras. Revisa los que faltan uno por uno." }
}

/** Descarta (no cuenta en el mes) o vuelve a revisión. Al reabrir se suelta el vínculo; el gasto y el stock no se tocan. */
export async function setFiscalStatus(id: string, status: "DISCARDED" | "REVIEW"): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success || (status !== "DISCARDED" && status !== "REVIEW")) return NOT_FOUND
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const raw = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!raw) return NOT_FOUND
    const doc = withVat(raw)
    if (doc.payableId && !doc.adjusted && (await db.taxDocument.count({ where: { businessId: ctx.businessId, payableId: doc.payableId, adjusted: true } }))) return { ok: false, message: "Tiene notas que cambiaron lo que debes. Vuelve primero esas notas a revisión." }
    const changed = await db.$transaction(async (tx) => {
      const { count } = await tx.taxDocument.updateMany({
        where: { id, businessId: ctx.businessId, status: status === "DISCARDED" ? "REVIEW" : { not: "REVIEW" }, payableId: doc.payableId },
        data: { status, expenseId: null, payableId: null, saleId: null, adjusted: false, approvedAt: null, approvedById: null },
      })
      // Lo que la nota cambió en la deuda se deshace: si no, al aprobarla otra vez se contaría dos veces.
      if (count && doc.payableId && doc.adjusted) {
        const f = expenseFigures(doc)
        const p = await tx.payable.findFirst({ where: { id: doc.payableId, businessId: ctx.businessId } })
        if (p) {
          const amount = p.amount - f.amount
          if (amount < p.paidAmount) throw new Stop("Lo que sumó esta nota ya se pagó. No se puede volver a revisión.")
          const { count: done } = await tx.payable.updateMany({
            where: { id: p.id, amount: p.amount, paidAmount: p.paidAmount },
            data: { amount, specificTax: Math.max(0, Math.min(amount, p.specificTax - f.specificTax)), paidAt: amount === p.paidAmount ? (p.paidAt ?? new Date()) : null },
          })
          if (!done) throw new Stop(CHANGED)
        }
      }
      return count
    })
    if (!changed) return { ok: false, message: CHANGED }
    await logActivity(ctx, "gastos", `${status === "DISCARDED" ? "Descartó" : "Volvió a revisión"} ${nameOf(doc)}`)
  } catch (error) {
    if (error instanceof Stop) return { ok: false, message: error.message }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: status === "DISCARDED" ? "Documento descartado" : "En revisión otra vez" }
}

/** Elimina el documento y su archivo. Lo aprobado se reabre antes, para no perder el respaldo de un gasto por error. */
export async function deleteFiscalDocument(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return NOT_FOUND
  try {
    const blocked = gate(ctx)
    if (blocked) return blocked
    const doc = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!doc) return NOT_FOUND
    const { count } = await db.taxDocument.deleteMany({ where: { id, businessId: ctx.businessId, status: { not: "APPROVED" } } })
    if (!count) return { ok: false, message: "Está aprobado: vuelve a ponerlo en revisión para eliminarlo." }
    if (doc.fileId) await dropUnusedFile(ctx.businessId, doc.fileId)
    await logActivity(ctx, "gastos", `Eliminó ${nameOf(doc)}${doc.date ? ` del ${formatDate(doc.date, ctx.timezone)}` : ""} por ${formatMoney(doc.total, ctx.currency)}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal", "layout")
  return { ok: true, message: "Documento eliminado" }
}
