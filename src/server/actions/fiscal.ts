"use server"

import { revalidatePath } from "next/cache"
import { formatMoney } from "@/lib/currency"
import { dateKeyToInstant, formatDate, toDateKey, toMonthKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { checkDocument, docKey, docLabel, expenseFigures, isCreditNote, lineCosts, SOURCE_RANK, type FiscalSource } from "@/lib/fiscal"
import { approveSchema, fiscalDocSchema, fiscalSettingsSchema, monthKey, receiptsSchema, type ApproveInput, type FiscalDocInput } from "@/lib/fiscal-input"
import { formatRut } from "@/lib/rut"
import { idSchema } from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"
import { dropUnusedFile, fiscalOpen, noonOf } from "@/server/fiscal"
import { recordPriceChange } from "@/server/price-history"
import { purchaseCategory } from "@/server/purchases"
import { findPairs, isLinked } from "@/server/queries/fiscal"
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
        ...(doc.inRcv ? {} : { period: toMonthKey(date, ctx.timezone) }),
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
        const doc = await tx.taxDocument.findFirst({ where: { id, businessId: ctx.businessId }, include: { items: { orderBy: { line: "asc" } } } })
        if (!doc) throw new Stop(NOT_FOUND.message)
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
        const link: { expenseId?: string; payableId?: string } = {}
        if (isLinked(doc) && d.mode !== "NONE") throw new Stop(CHANGED)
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
            where: { id: d.linkId ?? "", businessId: ctx.businessId, paidAt: null, taxDocuments: { some: { folio: doc.refFolio, partyRut: doc.partyRut } } },
          })
          if (!credit || !p || p.amount - p.paidAmount < doc.total) throw new Stop("Esa factura ya no debe tanto. Recarga la página.")
          const amount = p.amount - doc.total
          const done = await tx.payable.updateMany({
            where: { id: p.id, paidAt: null, paidAmount: p.paidAmount, amount: p.amount },
            data: { amount, specificTax: Math.max(0, Math.min(amount, p.specificTax + f.specificTax)), ...(amount === p.paidAmount ? { paidAt: new Date() } : {}) },
          })
          if (!done.count) throw new Stop(CHANGED)
          link.payableId = p.id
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
  const done = { PAID: "Gasto anotado", PENDING: "Pago pendiente anotado", LINK: "Documento vinculado", DISCOUNT: "Se descontó de lo que debes", NONE: "Documento archivado" }[d.mode]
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
        const doc = await tx.taxDocument.findFirst({ where: { id: docId, businessId: ctx.businessId, status: { not: "DISCARDED" }, expenseId: null, payableId: null, saleId: null } })
        if (!doc) return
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
    const doc = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId } })
    if (!doc) return NOT_FOUND
    const changed = await db.$transaction(async (tx) => {
      const { count } = await tx.taxDocument.updateMany({
        where: { id, businessId: ctx.businessId, status: status === "DISCARDED" ? "REVIEW" : { not: "REVIEW" }, payableId: doc.payableId },
        data: { status, expenseId: null, payableId: null, saleId: null, approvedAt: null, approvedById: null },
      })
      // Lo que una nota de crédito restó de la deuda vuelve a deberse: si no, al aprobarla otra vez se restaría dos veces.
      if (count && doc.payableId && isCreditNote(doc.type)) {
        await tx.payable.updateMany({ where: { id: doc.payableId, businessId: ctx.businessId }, data: { amount: { increment: doc.total }, specificTax: { decrement: expenseFigures(doc).specificTax }, paidAt: null } })
      }
      return count
    })
    if (!changed) return { ok: false, message: CHANGED }
    await logActivity(ctx, "gastos", `${status === "DISCARDED" ? "Descartó" : "Volvió a revisión"} ${nameOf(doc)}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/fiscal", "layout")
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
