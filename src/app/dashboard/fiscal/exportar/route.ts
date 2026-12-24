import { formatMoney } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { db } from "@/lib/db"
import { docLabel, lineCosts, signOf, withVat, SOURCE_LABEL, type FiscalSource } from "@/lib/fiscal"
import { monthKey } from "@/lib/fiscal-input"
import { can } from "@/lib/roles"
import { formatRut } from "@/lib/rut"
import { createZip } from "@/lib/zip"
import { FILE_KEY, fiscalOpen, fiscalSettings } from "@/server/fiscal"
import { PdfReport, pdfResponse } from "@/server/pdf"
import { getFiscalMonth, monthBounds, type FiscalRow } from "@/server/queries/fiscal"
import { openBytes } from "@/server/secret-box"
import { requireBusiness } from "@/server/session"
import { writeXlsx } from "@/server/spreadsheet"

export const maxDuration = 60
/** Todos los originales de un mes en un .zip: más que esto se descargan uno por uno. */
const ZIP_MAX_BYTES = 80 * 1024 * 1024

const state = (d: FiscalRow) => (d.status === "REVIEW" ? (d.check.level === "baja" ? "Con datos por corregir" : "Por revisar") : d.linked ? "Registrado" : "Archivado")

/** Línea por línea lo comprado en el mes, con su costo por unidad y si se llevó al inventario. */
async function productRows(businessId: string, period: string, day: (d: Date | null) => string) {
  const docs = await db.taxDocument.findMany({
    where: { businessId, period, direction: "PURCHASE", status: { not: "DISCARDED" }, items: { some: {} } },
    orderBy: { date: "asc" },
    include: { items: { orderBy: { line: "asc" }, include: { product: { select: { name: true } } } } },
  })
  return [
    ["Emisión", "Folio", "Proveedor", "Detalle", "Cantidad", "Unidad", "Neto", "Con impuestos", "Producto en OrdenSimple", "Unidades", "En inventario"],
    ...docs.flatMap((raw) => {
      const d = withVat(raw)
      const costs = lineCosts(d, d.items)
      const k = signOf(d.type)
      return d.items.map((i, n) => [day(d.date), d.folio, d.partyName, i.description, i.quantity, i.unit, k * i.amount, k * costs[n], i.product?.name ?? "", i.product ? i.quantity * i.factor : null, i.appliedAt ? "Sí" : "No"])
    }),
  ]
}

/** Informe del mes para el contador: PDF, Excel o los archivos originales. */
export async function GET(request: Request) {
  const ctx = await requireBusiness()
  if (!can(ctx.role, "suppliers:manage") || !can(ctx.role, "reports:view") || !fiscalOpen(ctx)) return new Response("No tienes permiso para descargar este informe.", { status: 403 })
  const params = new URL(request.url).searchParams
  const month = monthKey.safeParse(params.get("mes"))
  if (!month.success) return new Response("Mes inválido.", { status: 400 })
  const format = params.get("formato")

  if (format === "zip") {
    const files = await db.taxFile.findMany({
      where: { businessId: ctx.businessId, documents: { some: { period: month.data, status: { not: "DISCARDED" } } } },
      select: { id: true, size: true, name: true, documents: { select: { direction: true, type: true, folio: true, partyRut: true } } },
    })
    if (!files.length) return new Response("Este mes no tiene archivos originales.", { status: 404 })
    if (files.reduce((s, f) => s + f.size, 0) > ZIP_MAX_BYTES) return new Response("Son demasiados archivos para un solo .zip. Descárgalos desde cada documento.", { status: 413 })
    const contents = []
    const used = new Set<string>()
    for (const f of files) {
      const row = await db.taxFile.findFirstOrThrow({ where: { id: f.id, businessId: ctx.businessId }, select: { data: true } })
      const d = f.documents[0]
      const ext = f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".")).toLowerCase() : ""
      const base = f.documents.length === 1 && d.folio ? `${d.direction === "SALE" ? "ventas" : "compras"}/${docLabel(d.type)} ${d.folio}${d.partyRut ? ` ${d.partyRut}` : ""}` : `otros/${f.name.slice(0, f.name.length - ext.length)}`
      let name = `${base}${ext}`
      for (let n = 2; used.has(name); n++) name = `${base} (${n})${ext}`
      used.add(name)
      contents.push({ name, content: openBytes(row.data, FILE_KEY) })
    }
    const zip = createZip(contents)
    // Por partes: una respuesta entera de varios MB pasa el tope de Vercel.
    let at = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (at >= zip.length) return c.close()
        c.enqueue(new Uint8Array(zip.subarray(at, (at += 256 * 1024))))
      },
    })
    return new Response(stream, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="documentos-${month.data}.zip"`, "Cache-Control": "no-store" } })
  }

  const [data, { rut }] = await Promise.all([getFiscalMonth(ctx.businessId, month.data, ctx.timezone), fiscalSettings(ctx.businessId)])
  const { totals: t } = data
  const { from } = monthBounds(month.data, ctx.timezone)
  const monthText = formatDate(from, ctx.timezone, { month: "long", year: "numeric" })
  const docs = data.docs.filter((d) => d.status !== "DISCARDED").sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0))
  const notInRcv = new Set(data.notInRcv)
  const warnings = (d: FiscalRow) => [...d.check.issues.map((i) => i.text), ...(d.verified ? [] : ["Sin verificar con el XML ni con el registro del SII."]), ...(d.credit?.state === "revisar" && d.verified ? [d.credit.text] : []), ...(notInRcv.has(d.id) ? ["No está en el registro del SII que se subió."] : [])].join(" ")
  const day = (d: Date | null) => (d ? formatDate(d, ctx.timezone, { day: "2-digit", month: "2-digit", year: "numeric" }) : "")

  if (format === "excel") {
    const head = ["Emisión", "Mes tributario", "Tipo", "Folio", "RUT", "Razón social", "Exento", "Neto", "IVA", "IVA no recuperable", "Otros impuestos", "Total", "Origen", "En registro SII", "Verificado", "Descuenta IVA", "Corrige a", "Estado", "Pago", "Por pagar", "Vence", "Observaciones"]
    const rows = (direction: string) => [
      head,
      ...docs
        .filter((d) => d.direction === direction)
        .map((d) => {
          const k = signOf(d.type)
          return [day(d.date), d.period, docLabel(d.type), d.folio, formatRut(d.partyRut), d.partyName, k * d.exempt, k * d.net, k * d.vat, k * d.vatLost, k * d.otherTax, k * d.total, SOURCE_LABEL[d.source as FiscalSource], d.inRcv ? "Sí" : "No", d.verified ? "Sí" : "No", d.credit?.text ?? "", d.refFolio ? `${d.refType ? docLabel(d.refType) : "Documento"} ${d.refFolio}` : "", state(d), d.payment?.text ?? "", d.payment?.owed || null, day(d.payment?.dueDate ?? null), warnings(d)]
        }),
    ]
    const widths = [12, 14, 22, 12, 14, 34, 12, 12, 12, 16, 16, 12, 20, 14, 12, 44, 24, 20, 14, 12, 12, 60]
    const file = writeXlsx([
      {
        name: "Resumen",
        widths: [48, 18],
        rows: [
          [`${ctx.business.name}, ${monthText}`, "Monto"],
          ["RUT", formatRut(rut)],
          ["Compras: neto", t.purchases.net],
          ["Compras: exento", t.purchases.exempt],
          ["Compras: IVA que se descuenta", t.credit],
          ["Compras: otros impuestos", t.purchases.otherTax],
          ["Compras: total", t.purchases.total],
          ["Compras: IVA por confirmar (incluido en lo que se descuenta)", data.toConfirm],
          ["Compras: por pagar", data.owed],
          ["Ventas con factura: neto", t.sales.net],
          ["Ventas con factura: exento", t.sales.exempt],
          ["Ventas con factura: IVA", t.sales.vat],
          ["Boletas afectas del mes (con IVA)", data.receipts.receipts],
          ["Boletas afectas del mes: IVA", t.receiptsVat],
          ["Boletas exentas del mes", data.receipts.receiptsExempt],
          ["IVA de ventas menos IVA de compras", t.balance],
          ["Ventas anotadas en OrdenSimple", data.recordedSales.total],
          ["Gastos con factura sin su documento", data.looseExpenses.total],
          ["Documentos con datos por corregir (no suman)", data.unread],
          ["", null],
          ["Calculado con los documentos subidos. No reemplaza al registro del SII ni a la declaración.", null],
        ],
      },
      { name: "Compras", rows: rows("PURCHASE"), widths },
      { name: "Ventas", rows: rows("SALE"), widths },
      { name: "Productos", rows: await productRows(ctx.businessId, month.data, day), widths: [12, 12, 30, 40, 10, 10, 14, 14, 30, 12, 14] },
    ])
    return new Response(new Uint8Array(file), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="ordenfiscal-${month.data}.xlsx"`, "Cache-Control": "no-store" },
    })
  }

  const money = (n: number) => formatMoney(n, ctx.currency)
  const pdf = await PdfReport.create({ businessName: ctx.business.name, title: "Informe para el contador", subtitle: `${monthText}${rut ? `, RUT ${formatRut(rut)}` : ""}`, generated: formatDate(new Date(), ctx.timezone), landscape: true })
  pdf.kpis([
    { label: "Compras del mes", value: money(t.purchases.total), sub: `${t.purchases.count} documentos` },
    { label: "IVA que se descuenta", value: money(t.credit), sub: data.toConfirm ? `${money(data.toConfirm)} por confirmar` : undefined },
    { label: "Ventas del mes", value: money(t.salesTotal), sub: data.receipts.receipts ? "Facturas y boletas" : "Solo facturas" },
    { label: "IVA de las ventas", value: money(t.debit), sub: `Diferencia: ${money(t.balance)}` },
  ])
  pdf.paragraph("Calculado con los documentos que subió el negocio: archivos XML, Registro de Compras y Ventas descargado del SII e imágenes. No reemplaza al registro del SII ni a la declaración.")
  const columns = [
    { label: "Emisión", width: 9 },
    { label: "Tipo", width: 15 },
    { label: "Folio", width: 9 },
    { label: "RUT", width: 11 },
    { label: "Razón social", width: 24 },
    { label: "Exento", width: 10, align: "right" as const },
    { label: "Neto", width: 10, align: "right" as const },
    { label: "IVA", width: 10, align: "right" as const },
    { label: "Otros", width: 9, align: "right" as const },
    { label: "Total", width: 11, align: "right" as const },
  ]
  const cells = (d: FiscalRow) => {
    const k = signOf(d.type)
    const m = (n: number) => (n < 0 ? `-${money(-n)}` : money(n))
    return [day(d.date), docLabel(d.type), d.folio ?? "", formatRut(d.partyRut), d.partyName ?? "", m(k * d.exempt), m(k * d.net), m(k * d.vat), m(k * (d.otherTax + d.vatLost)), m(k * d.total)]
  }
  for (const [title, direction, sum] of [["Compras", "PURCHASE", t.purchases], ["Ventas con factura", "SALE", t.sales]] as const) {
    pdf.heading(title)
    pdf.table(columns, docs.filter((d) => d.direction === direction && d.check.level !== "baja").map(cells), {
      empty: "Sin documentos en este mes.",
      total: ["Total", "", "", "", "", money(sum.exempt), money(sum.net), money(sum.vat), "", money(sum.total)],
    })
  }
  const review = docs.filter((d) => d.status === "REVIEW" || warnings(d))
  if (review.length) {
    pdf.heading("Por revisar")
    pdf.table(
      [
        { label: "Documento", width: 24 },
        { label: "Razón social", width: 22 },
        { label: "Total", width: 10, align: "right" },
        { label: "Estado", width: 14 },
        { label: "Qué revisar", width: 60 },
      ],
      review.map((d) => [`${docLabel(d.type)} ${d.folio ?? ""}`, d.partyName ?? "", money(d.total), state(d), warnings(d)]),
    )
  }
  if (data.looseExpenses.count) pdf.paragraph(`Hay ${data.looseExpenses.count} gastos anotados con factura por ${money(data.looseExpenses.total)} que no tienen su documento en OrdenFiscal.`)
  return pdfResponse(await pdf.save(), `ordenfiscal-${month.data}.pdf`)
}
