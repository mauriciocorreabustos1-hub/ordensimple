// Pruebas de OrdenFiscal: lectores (RUT, XML, registro del SII, timbre), cuentas con reglas fijas y las acciones de
// verdad contra la base LOCAL, con dos negocios para comprobar que ninguno ve ni toca lo del otro.
// Correr con:  npm run test:fiscal

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, beforeEach, describe, mock, test } from "node:test"
import { gzipSync } from "node:zlib"
import { db } from "@/lib/db"
import { parseDteXml, parseStamp } from "@/lib/dte"
import { checkDocument, docKey, expenseFigures, fiscalTotals, lineCosts, matchProduct, orient, splitTotal, surePairs, type Checkable } from "@/lib/fiscal"
import { parseInvoiceText } from "@/lib/pdf-invoice"
import { BILLING_ENABLED } from "@/lib/plans"
import { parseRcv } from "@/lib/rcv"
import { can, type Permission } from "@/lib/roles"
import { formatRut, parseRut } from "@/lib/rut"
import { vatFromGross } from "@/lib/vat"
import { parseXml, xmlText } from "@/lib/xml"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"
const OWN = "76086428-5"
const SUP = "96790240-3"
const OTHER = "77398220-1"

type X = { type?: number; folio?: number; from?: string; to?: string; date?: string; net?: number; exe?: number; vat?: number; total?: number; extra?: string; items?: string; ref?: string; name?: string }
const dte = ({ type = 33, folio = 101, from = SUP, to = OWN, date = "2026-11-10", net = 10_000, exe = 0, vat = 1900, total = net + exe + vat, extra = "", items = "", ref = "", name = "Distribuidora Ñandú &amp; Cía" }: X) =>
  `<DTE version="1.0"><Documento ID="F${folio}"><Encabezado><IdDoc><TipoDTE>${type}</TipoDTE><Folio>${folio}</Folio><FchEmis>${date}</FchEmis><FchVenc>2026-12-10</FchVenc></IdDoc><Emisor><RUTEmisor>${from}</RUTEmisor><RznSoc>${name}</RznSoc></Emisor><Receptor><RUTRecep>${to}</RUTRecep><RznSocRecep>Mi Negocio</RznSocRecep></Receptor><Totales><MntNeto>${net}</MntNeto><MntExe>${exe}</MntExe><TasaIVA>19</TasaIVA><IVA>${vat}</IVA>${extra}<MntTotal>${total}</MntTotal></Totales></Encabezado>${items}${ref}</Documento></DTE>`
const item = (name: string, qty: number, amount: number, more = "") => `<Detalle><NroLinDet>1</NroLinDet>${more}<NmbItem>${name}</NmbItem><QtyItem>${qty}</QtyItem><MontoItem>${amount}</MontoItem></Detalle>`
const file = (body: string) => Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?>\n${body}`, "latin1")

const HEAD = "Nro;Tipo Doc;Tipo Compra;RUT Proveedor;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse;Monto Exento;Monto Neto;Monto IVA Recuperable;Monto Iva No Recuperable;Codigo IVA No Rec.;Monto Total;IVA uso Comun"
const rcv = (rows: string[]) => Buffer.from([HEAD, ...rows].join("\r\n") + "\r\n", "latin1")
const rcvName = "RCV_COMPRA_REGISTRO_76086428-5_202611.csv"

const pdfText = `MOLINOS DEL SUR S.A.\tR.U.T.: 96.790.240-3
Giro: Molienda de trigo\tFACTURA ELECTRÓNICA
AV. MATTA N° 500, Santiago\tNº 1.234
S.I.I. - SANTIAGO CENTRO
Señor(es): Panadería La Espiga\tFecha Emisión: 2 de Diciembre de 2026
R.U.T.: 76.086.428-5\tVencimiento: 01/01/2027
Descripción\tCantidad\tPrecio\tTotal
Harina 25 kg\t4\t20.000\t80.000
Total ítems: 1
MONTO NETO\t$ 80.000
I.V.A. 19%\t$ 15.200
TOTAL\t$ 95.200
Timbre Electrónico SII
Res. 80 de 22-08-2014`

describe("lectores", () => {
  test("PDF: toma lo rotulado y las cifras solo si cuadran", () => {
    const d = parseInvoiceText(pdfText, OWN)!
    assert.deepEqual([d.type, d.folio, d.issuerRut, d.receiverRut, d.date, d.dueDate], [33, "1234", SUP, OWN, "2026-12-02", "2027-01-01"])
    assert.deepEqual([d.issuerName, d.receiverName, d.net, d.exempt, d.vat, d.total, d.notes], ["MOLINOS DEL SUR S.A.", "Panadería La Espiga", 80_000, 0, 15_200, 95_200, []])
    // El timbre manda: si el texto no cuadra con su total, se calcula y se avisa.
    const stamp = parseStamp(`<TED><DD><RE>${SUP}</RE><TD>33</TD><F>1234</F><FE>2026-12-03</FE><RR>${OWN}</RR><RSR>LA ESPIGA</RSR><MNT>119000</MNT></DD></TED>`)
    const s = parseInvoiceText(pdfText, OWN, stamp)!
    assert.deepEqual([s.date, s.net, s.vat, s.total, s.notes.length], ["2026-12-03", 100_000, 19_000, 119_000, 1])
    assert.equal(parseInvoiceText("Cotización N° 5\nTotal $ 10.000", OWN), null)
  })

  test("PDF: productos línea por línea, y ninguno si algo no cuadra", () => {
    const make = (head: string, rows: string[], net: number, exempt = 0) =>
      parseInvoiceText(`RUT 96.790.240-3\nFACTURA ELECTRONICA\nN° 5\nRUT 76.086.428-5\n${head}\n${rows.join("\n")}\nNeto\t${net}\nExento\t${exempt}\nIVA 19%\t${Math.round(net * 0.19)}\nTotal\t${net + exempt + Math.round(net * 0.19)}`, OWN)!.items.map((i) => [i.code, i.description, i.quantity, i.unit, i.amount, i.exempt])
    const H = "Código\tDescripción\tCantidad\tUn\tPrecio\tDesc\tTotal"
    assert.deepEqual(parseInvoiceText(pdfText, OWN)!.items.map((i) => [i.description, i.quantity, i.amount]), [["Harina 25 kg", 4, 80_000]])
    assert.deepEqual(make(H, ["7801234567890\tAceite 1 L\t12\tUN\t1.500\t18.000", "A-20\tQueso\t2,5\tKG\t8.000\t10%\t18.000", "1001\tSal\t10\tUN\t500\t1.000\t4.000", "Lote 55, vence 2027"], 40_000), [
      ["7801234567890", "Aceite 1 L", 12, "UN", 18_000, false],
      ["A-20", "Queso", 2.5, "KG", 18_000, false],
      ["1001", "Sal", 10, "UN", 4000, false],
    ])
    assert.deepEqual(make("Detalle\tP. Unitario\tCant\tTotal", ["Pan\t100\t30\t3.000"], 3000)[0][2], 30)
    assert.deepEqual(make("Descripción\tPrecio\tTotal", ["Harina 25 kg 4\t20.000\t80.000", "Flete\t5.000"], 85_000).map((i) => [i[1], i[2]]), [["Harina 25 kg", 4], ["Flete", 1]])
    assert.deepEqual(make(H, ["Libro\t1\t2.000\tEX\t2.000", "Lápiz\t2\t500\t1.000"], 1000, 2000).map((i) => i[5]), [true, false])
    assert.deepEqual(make(H, ["Libro\t1\t2.000\t2.000", "Lápiz\t2\t500\t1.000"], 1000, 2000), [], "no se sabe cuál es exento")
    assert.deepEqual(make(H, ["Aceite\t12\t1.500\t18.000"], 20_000), [], "falta una línea")
    assert.deepEqual(make(H, ["Aceite\t12\t1.700\t18.000"], 18_000), [], "la línea no cuadra")
  })

  test("PDF: otros diseños, ventas propias, notas, exentas y totales en tabla", () => {
    const table = parseInvoiceText(`R.U.T.: 96790240-3\nFACTURA ELECTRONICA\nN° 77\nComercial Sur Ltda.\nCLIENTE: Mi Negocio\tRUT: 76086428-5\nFECHA EMISION\tFECHA VENCIMIENTO\n05-11-2026\t05-12-2026\nNETO\tEXENTO\tIVA\tTOTAL\n10.000\t500\t1.900\t12.400`, OWN)!
    assert.deepEqual([table.folio, table.issuerName, table.date, table.dueDate, table.net, table.exempt, table.vat, table.total], ["77", "Comercial Sur Ltda.", "2026-11-05", "2026-12-05", 10_000, 500, 1900, 12_400])
    const fuel = parseInvoiceText(`RUT 96.790.240-3\nFACTURA ELECTRÓNICA\nFOLIO: 9\nFecha: 05-Nov-2026\nRUT: 76.086.428-5\nNeto $10.000  IVA (19%) $1.900  Impuesto específico $3.000  Total $14.900`, OWN)!
    assert.deepEqual([fuel.folio, fuel.date, fuel.net, fuel.vat, fuel.otherTax, fuel.total], ["9", "2026-11-05", 10_000, 1900, 3000, 14_900])
    const sale = parseInvoiceText(pdfText.replace("96.790.240-3", "@").replace("76.086.428-5", "96.790.240-3").replace("@", "76.086.428-5"), OWN)!
    assert.deepEqual([sale.issuerRut, sale.receiverRut, orient(sale, OWN)?.direction], [OWN, SUP, "SALE"])
    const note = parseInvoiceText(`RUT 96.790.240-3\nNOTA DE CRÉDITO ELECTRÓNICA\nN° 12\nFecha emisión 2026-11-20\nRUT 76.086.428-5\nReferencia: Factura Electrónica N° 1234 del 2026-11-02\nNeto 1.000\nIVA 190\nTotal 1.190`, OWN)!
    assert.deepEqual([note.type, note.folio, note.refType, note.refFolio, note.date, note.total], [61, "12", 33, "1234", "2026-11-20", 1190])
    const exempt = parseInvoiceText(`RUT 96.790.240-3\nFACTURA NO AFECTA O EXENTA ELECTRÓNICA\nN° 3\nTotal $ 45.000`, OWN)!
    assert.deepEqual([exempt.type, exempt.exempt, exempt.vat, exempt.total, exempt.date], [34, 45_000, 0, 45_000, null])
    const guide = parseInvoiceText("RUT 96.790.240-3\nGUÍA DE DESPACHO ELECTRÓNICA\nN° 8", OWN)!
    assert.deepEqual([guide.type, guide.notes.length], [null, 1])
  })

  test("PDF: un texto enorme o torcido no cuelga la lectura", () => {
    const from = performance.now()
    for (const s of ["N ".repeat(30_000), "1.111".repeat(12_000), "TOTAL ".repeat(10_000), "FACTURA ELECTRONICA N° ".repeat(2600), ("FACTURA ELECTRONICA\t" + "9".repeat(380) + "\n").repeat(150), "Detalle\tCant\tTotal\n" + ("Pan\t" + "3\t".repeat(190) + "\n").repeat(500), "Detalle\tCant\tTotal\n" + ("Pan\t" + "1\t".repeat(12) + "1\n").repeat(500)]) parseInvoiceText(s, OWN)
    assert.ok(performance.now() - from < 1500)
  })

  test("RUT: revisa el dígito y lo escribe siempre igual", () => {
    assert.equal(parseRut("76.086.428-5"), OWN)
    assert.equal(parseRut("076086428-5"), OWN)
    assert.equal(parseRut("76.086.428-6"), null)
    assert.equal(parseRut("16.127.234-k"), parseRut("16127234K"))
    assert.equal(parseRut("<script>"), null)
    assert.equal(formatRut(OWN), "76.086.428-5")
  })
  test("XML: tildes en ISO-8859-1, y rechaza entidades, basura y archivos cortados", () => {
    const { docs } = parseDteXml(xmlText(file(dte({}))))
    assert.equal(docs[0].issuerName, "Distribuidora Ñandú & Cía")
    assert.equal(docs[0].date, "2026-11-10")
    assert.throws(() => parseXml(`<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>`))
    for (const bad of ["<a><b></a>", "<a>", "hola", "", "<a></a><", "<".repeat(5000)]) assert.throws(() => parseXml(bad), bad.slice(0, 10))
    assert.throws(() => parseXml("<a>".repeat(60) + "</a>".repeat(60)))
  })
  test("un XML enorme o torcido no cuelga el servidor", () => {
    const start = performance.now()
    assert.throws(() => parseXml(`<a ${"x=\"1\" ".repeat(60_000)}`))
    assert.throws(() => parseXml(`<a ${"'".repeat(100_001)}`))
    for (const s of ["<" + "a".repeat(400_000), "<a".repeat(200_000), "<a>" + "<!--".repeat(100_000), "<a " + "\"'".repeat(200_000), "<a>" + "<![CDATA[".repeat(50_000)]) assert.throws(() => parseXml(s))
    assert.equal(parseXml(`<a x="1>2" y='/'><b/><c z="/" /></a>`).children[0].children.length, 2)
    assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`)
  })
  test("envío con varios documentos, guías aparte y otros cargos separados del neto", () => {
    const r = parseDteXml(`<EnvioDTE><SetDTE>${dte({})}${dte({ folio: 102, total: 12_400 })}${dte({ type: 52, folio: 9 })}</SetDTE></EnvioDTE>`)
    assert.deepEqual([r.docs.length, r.skipped, r.docs[1].otherTax, r.docs[1].notes.length], [2, 1, 500, 1])
  })
  test("impuestos adicionales suman y retenciones restan", () => {
    const tax = (c: number, m: number) => `<ImptoReten><TipoImp>${c}</TipoImp><TasaImp>1</TasaImp><MontoImp>${m}</MontoImp></ImptoReten>`
    assert.equal(parseDteXml(dte({ extra: tax(26, 2050), total: 13_950 })).docs[0].otherTax, 2050)
    assert.equal(parseDteXml(dte({ type: 46, extra: tax(15, 1900), total: 10_000 })).docs[0].otherTax, -1900)
  })
  test("timbre de la foto", () => {
    const s = parseStamp(`<TED version="1.0"><DD><RE>${SUP}</RE><TD>33</TD><F>77</F><FE>2026-11-03</FE><RR>${OWN}</RR><RSR>Mi Negocio</RSR><MNT>11900</MNT><IT1>Pan</IT1></DD></TED>`)
    assert.deepEqual([s?.type, s?.folio, s?.total, s?.issuerRut], [33, "77", 11_900, SUP])
    assert.equal(parseStamp("https://malo.cl"), null)
  })
  test("registro del SII: por nombre de columna, con tildes y ; al final", () => {
    const rows = [HEAD.split(";"), ["1", "33", "Del Giro", "96.790.240-3", "Proveedor", "101", "10/11/2026", "", "", "0", "10000", "1900", "0", "", "11900", "0"], ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""], ["2", "33", "Del Giro", SUP, "P", "102", "31/02/2026", "", "", "500", "1000", "190", "", "", "1890", "10"]]
    const r = parseRcv(rows, rcvName)
    assert.deepEqual([r.direction, r.period, r.rut, r.docs.length], ["PURCHASE", "2026-11", OWN, 2])
    assert.deepEqual([r.docs[0].date, r.docs[1].date, r.docs[1].otherTax, r.docs[1].notes.length], ["2026-11-10", null, 200, 1])
    const moved = rows.map((x) => [...x].reverse())
    assert.equal(parseRcv(moved, "x.csv").docs[0].total, 11_900)
    assert.throws(() => parseRcv([["Nombre", "Precio"], ["Pan", "1"]], "x.csv"))
    assert.throws(() => parseRcv(rows, "RCV_COMPRA_PENDIENTE_76086428-5_202611.csv"))
  })
})

describe("cuentas", () => {
  const good: Checkable = { source: "ia", direction: "PURCHASE", type: 33, folio: "1", partyRut: SUP, date: new Date("2026-11-10T15:00:00Z"), net: 10_000, exempt: 0, vat: 1900, vatLost: 0, otherTax: 0, total: 11_900, stamped: false, inRcv: false, rcvTotal: null, notes: [], items: [] }
  const now = new Date("2026-12-24T15:00:00Z")
  test("la confianza sale de las cuentas, no de la IA", () => {
    assert.equal(checkDocument(good, now).level, "media")
    assert.equal(checkDocument({ ...good, stamped: true }, now).level, "alta")
    assert.equal(checkDocument({ ...good, source: "xml" }, now).level, "alta")
    for (const bad of [{ total: 12_000 }, { vat: 1500, total: 11_500 }, { partyRut: null }, { folio: null }, { type: null }, { date: null }, { date: new Date("2027-02-01") }, { type: 34 }, { total: 0 }]) assert.equal(checkDocument({ ...good, ...bad }, now).level, "baja", JSON.stringify(bad))
    assert.equal(checkDocument({ ...good, source: "xml", rcvTotal: 11_000 }, now).level, "media")
  })
  test("el IVA que descuenta el gasto es exactamente el del documento", () => {
    for (const d of [
      { type: 33, net: 10_000, exempt: 0, vat: 1900, vatLost: 0, otherTax: 0, total: 11_900 },
      { type: 33, net: 10_000, exempt: 3000, vat: 1900, vatLost: 0, otherTax: 2050, total: 16_950 },
      { type: 33, net: 10_000, exempt: 0, vat: 900, vatLost: 1000, otherTax: 0, total: 11_900 },
      { type: 61, net: 10_000, exempt: 500, vat: 1900, vatLost: 0, otherTax: 0, total: 12_400 },
    ]) {
      const f = expenseFigures(d)
      assert.equal(f.hasInvoice, true)
      assert.ok(Math.abs(Math.abs(vatFromGross(f.amount - f.specificTax, 0.19)) - d.vat) <= 1, JSON.stringify(d))
      assert.equal(Math.sign(f.amount), d.type === 61 ? -1 : 1)
    }
    assert.deepEqual(expenseFigures({ type: 34, net: 0, exempt: 5000, vat: 0, vatLost: 0, otherTax: 0, total: 5000 }), { amount: 5000, hasInvoice: false, specificTax: 0 })
    assert.equal(expenseFigures({ type: 39, net: 100, exempt: 0, vat: 19, vatLost: 0, otherTax: 0, total: 119 }).hasInvoice, false)
    for (let t = 1; t < 5000; t += 7) assert.equal(splitTotal(t).net + splitTotal(t).vat, t)
  })
  test("el costo de las líneas suma el total: exento, descuentos e impuesto solo donde corresponde", () => {
    const d = { type: 33, net: 9000, exempt: 1000, vat: 1710, vatLost: 0, otherTax: 900, total: 12_610 }
    const c = lineCosts(d, [{ amount: 5000, exempt: false, taxCode: 26 }, { amount: 5000, exempt: false, taxCode: null }, { amount: 1000, exempt: true, taxCode: null }])
    assert.deepEqual(c, [6255, 5355, 1000])
  })
  test("las notas de crédito restan y las boletas suman su IVA", () => {
    const base = { direction: "PURCHASE", net: 10_000, exempt: 0, vat: 1900, vatLost: 0, otherTax: 0, total: 11_900 }
    const t = fiscalTotals([{ ...base, type: 33 }, { ...base, type: 33 }, { ...base, type: 61 }, { ...base, type: 39 }, { ...base, type: 33, direction: "SALE" }], 11_900)
    assert.deepEqual([t.credit, t.debit, t.balance, t.purchases.total], [1900, 3800, 1900, 23_800])
  })
  test("compra o venta según el RUT, también la factura de compra", () => {
    const doc = parseDteXml(dte({})).docs[0]
    assert.equal(orient(doc, OWN)?.direction, "PURCHASE")
    assert.equal(orient(doc, SUP)?.direction, "SALE")
    assert.equal(orient(doc, OTHER), null)
    assert.equal(orient(parseDteXml(dte({ type: 46, from: OWN, to: SUP })).docs[0], OWN)?.direction, "PURCHASE")
    assert.equal(docKey("PURCHASE", SUP, 33, "00101"), docKey("PURCHASE", SUP, 33, "101"))
    assert.equal(docKey("PURCHASE", null, 33, "1"), null)
  })
  test("productos: por código, por lo aprobado antes y, solo como sugerencia, por nombre", () => {
    const products = [{ id: "a", name: "Bebida cola 1,5 L", codes: ["7801610001196"] }, { id: "b", name: "Harina 25 kg", codes: ["12"] }]
    assert.deepEqual([matchProduct({ code: "7801610001196", description: "XX" }, products, [])?.productId, matchProduct({ code: "12", description: "XX" }, products, [])], ["a", null])
    assert.equal(matchProduct({ code: null, description: "HARINA SACO 25KG" }, products, [])?.sure, false)
    assert.equal(matchProduct({ code: "Z9", description: "cambió" }, products, [{ code: "Z9", description: "HAR", productId: "b", factor: 12 }])?.factor, 12)
    assert.equal(matchProduct({ code: "Z9", description: "h" }, products, [{ code: "Z9", description: "h", productId: "borrado", factor: 1 }]), null)
  })
  test("solo une parejas sin dudas", () => {
    const at = (d: number) => new Date(Date.UTC(2026, 10, d, 15))
    const docs = [{ id: "1", total: 100, date: at(1) }, { id: "2", total: 200, date: at(1) }, { id: "3", total: 300, date: at(1) }, { id: "4", total: 300, date: at(2) }]
    const rows = [{ id: "a", amount: 100, date: at(2) }, { id: "b", amount: 200, date: at(1) }, { id: "c", amount: 200, date: at(2) }, { id: "d", amount: 300, date: at(1) }, { id: "e", amount: 100, date: at(20) }]
    assert.deepEqual(surePairs(docs, rows, 3).map((p) => p.docId + p.row.id), ["1a"])
  })
})

describe("acciones", { concurrency: false }, () => {
  const tag = randomUUID().slice(0, 8)
  const user = `t-${tag}`
  let A = ""
  let B = ""
  let ctx: BusinessContext
  let fiscal: typeof import("@/server/fiscal")
  let actions: typeof import("@/server/actions/fiscal")
  let queries: typeof import("@/server/queries/fiscal")
  let payables: typeof import("@/server/actions/payables")
  let ai: { status?: number; body?: unknown; calls: { url: string; init: RequestInit }[] }

  const use = (businessId: string, role: "OWNER" | "EMPLOYEE" = "OWNER", plan = "PRO") => {
    ctx = { user: { id: user, name: "Prueba" }, role, businessId, currency: "CLP", timezone: TZ, business: { id: businessId, name: "P", plan, country: "CL" }, settings: { chargesVat: true }, member: { id: "m" } } as unknown as BusinessContext
  }
  const up = (body: string, name = "f.xml") => fiscal.importFile(ctx, name, file(body))
  const none = { mode: "NONE" as const, items: [] }

  before(async () => {
    class PermissionError extends Error {}
    mock.module("../src/server/session.ts", {
      namedExports: {
        PermissionError,
        requireBusiness: async () => ctx,
        assertCan: (c: BusinessContext, p: Permission) => {
          if (!can(c.role, p)) throw new PermissionError("No tienes permiso")
        },
      },
    })
    mock.module("next/cache", { namedExports: { revalidatePath() {}, revalidateTag() {}, unstable_cache: (f: unknown) => f } })
    process.env.BETTER_AUTH_SECRET ||= "solo-para-pruebas-locales-0123456789"
    await db.user.create({ data: { id: user, name: "Prueba", email: `${user}@prueba.test` } })
    for (const n of ["A", "B"]) {
      const b = await db.business.create({ data: { name: `Prueba ${n} ${tag}`, country: "CL", settings: { create: { taxId: formatRut(OWN) } }, expenseCategories: { create: { name: "Proveedores", isVariable: true, isDefault: true } } } })
      if (n === "A") A = b.id
      else B = b.id
    }
    fiscal = await import("@/server/fiscal")
    actions = await import("@/server/actions/fiscal")
    queries = await import("@/server/queries/fiscal")
    payables = await import("@/server/actions/payables")
  })
  beforeEach(() => {
    use(A)
    delete process.env.ANTHROPIC_API_KEY
    ai = { calls: [] }
    mock.method(globalThis, "fetch", async (u: string, init: RequestInit) => {
      ai.calls.push({ url: String(u), init })
      return new Response(JSON.stringify(ai.body ?? {}), { status: ai.status ?? 200 })
    })
  })
  after(async () => {
    mock.restoreAll()
    await db.business.deleteMany({ where: { id: { in: [A, B] } } })
    await db.user.deleteMany({ where: { id: user } })
    await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: A } }, { key: { contains: B } }] } })
    await db.$disconnect()
  })

  test("el mismo documento por XML, registro y otra vez XML es uno solo", async () => {
    const first = await up(dte({ folio: 101 }))
    assert.equal(first.created, 1)
    assert.equal((await up(dte({ folio: 101 }))).duplicates, 1)
    // Otro archivo (distinto contenido) con el mismo folio tampoco se repite ni deja su archivo guardado.
    assert.equal((await up(`${dte({ folio: 101 })}\n`)).duplicates, 1)
    const row = `1;33;Del Giro;${SUP};Prov;101;10/11/2026;;;0;10000;1900;0;;11900;0;`
    const r = await fiscal.importFile(ctx, rcvName + ".gz", gzipSync(rcv([row, `2;33;Del Giro;${SUP};Prov;555;12/11/2026;;;0;2000;380;0;;2380;0;`])))
    assert.deepEqual([r.created, r.updated], [1, 1])
    const again = await fiscal.importFile(ctx, rcvName, rcv([row]))
    assert.deepEqual([again.created, again.updated, again.duplicates], [0, 0, 1])
    const doc = await db.taxDocument.findUniqueOrThrow({ where: { id: first.id } })
    assert.deepEqual([doc.source, doc.inRcv, doc.period, await db.taxFile.count({ where: { businessId: A } })], ["xml", true, "2026-11", 1])
    const both = await Promise.all([up(dte({ folio: 700 })), up(dte({ folio: 700 }))])
    assert.equal(both[0].created + both[1].created, 1)
    assert.equal(await db.taxDocument.count({ where: { businessId: A, folio: "700" } }), 1)
  })

  test("rechaza lo ajeno, lo que no es y lo que se hace pasar por otra cosa", async () => {
    await assert.rejects(up(dte({ from: SUP, to: OTHER })), /no es de tu negocio/)
    await assert.rejects(fiscal.importFile(ctx, "RCV_COMPRA_REGISTRO_96790240-3_202611.csv", rcv([`1;33;x;${SUP};P;1;10/11/2026;;;0;100;19;0;;119;0`])), /96\.790\.240-3/)
    await assert.rejects(fiscal.importFile(ctx, "f.pdf", Buffer.from("MZ\x90 programa")), /Sube un XML/)
    await assert.rejects(fiscal.importFile(ctx, "f.csv", Buffer.from("PK\x03\x04zip")), /tal como lo descargaste/)
    await assert.rejects(up("<a>hola</a>"), /no es un documento tributario/)
    await assert.rejects(fiscal.importFile(ctx, "x.gz", gzipSync(Buffer.alloc(30 * 1024 * 1024))), /demasiado grande/)
  })

  test("el original queda cifrado y se recupera igual", async () => {
    const { openBytes } = await import("@/server/secret-box")
    const raw = file(dte({ folio: 103 }))
    const { id } = await fiscal.importFile(ctx, "../../factura <1>.xml", raw)
    const { file: f } = await db.taxDocument.findUniqueOrThrow({ where: { id }, select: { file: true } })
    assert.ok(f && !Buffer.from(f.data).includes(Buffer.from("RUTEmisor")))
    assert.deepEqual(Buffer.from(openBytes(f.data, fiscal.FILE_KEY)), raw)
    assert.doesNotMatch(f.name, /[/<>\\]/)
    const broken = Uint8Array.from(f.data)
    broken[40] ^= 1
    assert.throws(() => openBytes(broken, fiscal.FILE_KEY))
  })

  test("aprobar crea proveedor, gasto, stock y costo de lo marcado, una sola vez", async () => {
    const [p, q] = await Promise.all([db.product.create({ data: { businessId: A, name: "Bebida", cost: 100, price: 1500, stock: 5, trackStock: true } }), db.product.create({ data: { businessId: A, name: "Vaso", cost: 50, price: 100, stock: 1, trackStock: true } })])
    const { id } = await up(dte({ folio: 104, items: item("CAJA BEBIDA", 2, 6000) + item("VASOS", 10, 4000) }))
    const d = await queries.getFiscalDocument(A, id!, TZ)
    const items = [
      { id: d!.items[0].id, productId: p.id, factor: 12, stock: true, cost: true },
      { id: d!.items[1].id, productId: q.id, factor: 1, stock: false, cost: false },
    ]
    const r = await Promise.all([1, 2].map(() => actions.approveFiscalDocument(id!, { mode: "PAID", items })))
    assert.equal(r.filter((x) => x.ok).length, 1)
    const [p2, q2, expenses, doc] = await Promise.all([db.product.findUniqueOrThrow({ where: { id: p.id } }), db.product.findUniqueOrThrow({ where: { id: q.id } }), db.expense.findMany({ where: { businessId: A }, include: { supplier: true } }), db.taxDocument.findUniqueOrThrow({ where: { id } })])
    assert.deepEqual([p2.stock, p2.cost, q2.stock, q2.cost], [29, Math.round(7140 / 24), 1, 50])
    assert.equal(expenses.length, 1)
    assert.deepEqual([expenses[0].amount, expenses[0].hasInvoice, expenses[0].specificTax, expenses[0].supplier?.taxId], [11_900, true, 0, SUP])
    assert.equal(doc.expenseId, expenses[0].id)
    assert.equal(await db.inventoryMovement.count({ where: { productId: p.id } }), 1)

    // Reabrir no permite sumar el stock dos veces, y ofrece el gasto que ya existe.
    assert.ok((await actions.setFiscalStatus(id!, "REVIEW")).ok)
    const again = await queries.getFiscalDocument(A, id!, TZ)
    assert.equal(again!.options[0].id, expenses[0].id)
    assert.ok((await actions.approveFiscalDocument(id!, { mode: "LINK", linkId: expenses[0].id, linkKind: "expense", items })).ok)
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock, 29)
    assert.equal(await db.expense.count({ where: { businessId: A } }), 1)

    // La próxima factura recuerda el producto y las 12 por caja.
    const next = await up(dte({ folio: 105, items: item("CAJA BEBIDA", 1, 3000) }))
    const n = await queries.getFiscalDocument(A, next.id!, TZ)
    assert.deepEqual([n!.items[0].match?.productId, n!.items[0].match?.factor, n!.items[0].match?.sure, n!.suggestedSupplierId], [p.id, 12, true, expenses[0].supplierId])
  })

  test("por pagar, abonos y nota de crédito: el IVA y la deuda cuadran", async () => {
    const { id } = await up(dte({ folio: 106, exe: 3000, total: 14_900 }))
    assert.equal((await actions.approveFiscalDocument(id!, { mode: "PENDING", items: [] })).ok, false)
    assert.ok((await actions.approveFiscalDocument(id!, { mode: "PENDING", dueDate: "2026-12-30", items: [] })).ok)
    const nc = await up(dte({ type: 61, folio: 9, net: 1000, vat: 190, ref: "<Referencia><NroLinRef>1</NroLinRef><TpoDocRef>33</TpoDocRef><FolioRef>106</FolioRef></Referencia>" }))
    const detail = await queries.getFiscalDocument(A, nc.id!, TZ)
    assert.equal(detail!.discount?.debt, 14_900)
    const pay = () => db.payable.findFirstOrThrow({ where: { id: detail!.discount!.payableId } })
    const discount = { mode: "DISCOUNT" as const, linkId: detail!.discount!.payableId, items: [] }
    assert.ok((await actions.approveFiscalDocument(nc.id!, discount)).ok)
    assert.deepEqual([(await pay()).amount, (await pay()).specificTax], [13_710, 3000])
    // Reabrirla devuelve la deuda: no se resta dos veces.
    assert.ok((await actions.setFiscalStatus(nc.id!, "REVIEW")).ok)
    assert.equal((await pay()).amount, 14_900)
    assert.ok((await actions.approveFiscalDocument(nc.id!, discount)).ok)
    const before = new Set((await db.expense.findMany({ where: { businessId: A }, select: { id: true } })).map((e) => e.id))
    assert.ok((await payables.markPayablePaid(discount.linkId, { amount: 5001 })).ok)
    assert.ok((await payables.markPayablePaid(discount.linkId)).ok)
    const paid = (await db.expense.findMany({ where: { businessId: A } })).filter((e) => !before.has(e.id))
    assert.deepEqual([paid.reduce((s, e) => s + e.amount, 0), paid.reduce((s, e) => s + e.specificTax, 0)], [13_710, 3000])
    const month = await queries.getFiscalMonth(A, "2026-11", TZ)
    assert.equal(month.looseExpenses.count, 0, "los abonos de una factura con documento no cuentan como sueltos")
  })

  test("PDF: se llena solo, queda por confirmar y el XML después lo completa sin repetirlo", async () => {
    const own = pdfText.replace("1.234", "9.001")
    const pdf = Buffer.from("%PDF-1.4 factura 9001")
    const a = await fiscal.importFile(ctx, "factura.pdf", pdf, null, own)
    assert.deepEqual([a.created, a.warning], [1, undefined])
    const d = (await queries.getFiscalDocument(A, a.id!, TZ))!
    assert.deepEqual([d.doc.source, d.doc.folio, d.doc.partyRut, d.doc.total, d.verified, d.credit?.state], ["pdf", "9001", SUP, 95_200, false, "revisar"])
    assert.deepEqual(d.items.map((i) => [i.description, i.quantity, i.amount]), [["Harina 25 kg", 4, 80_000]])
    assert.equal((await fiscal.importFile(ctx, "factura.pdf", pdf, null, own)).duplicates, 1)
    const x = await up(dte({ folio: 9001, date: "2026-12-02", net: 80_000, vat: 15_200, items: item("Harina", 4, 80_000) }))
    assert.deepEqual([x.updated, x.id], [1, a.id])
    assert.deepEqual([(await queries.getFiscalDocument(A, a.id!, TZ))!.verified, await db.taxDocument.count({ where: { businessId: A, folio: "9001" } })], [true, 1])
    // Sin texto ni timbre (escaneado): se guarda y se completa a mano, como antes.
    assert.match((await fiscal.importFile(ctx, "escaneado.pdf", Buffer.from("%PDF-1.4 imagen"), null, "")).warning ?? "", /Completa los datos/)
  })

  test("mes tributario e IVA: se eligen aparte de la fecha y Resultados los respeta, también con abonos", async () => {
    const { getIncomeStatement, getYearSummary } = await import("@/server/queries/results")
    const month = async (m: number) => (await getIncomeStatement(A, new Date(Date.UTC(2026, m - 1, 1, 3)), new Date(Date.UTC(2026, m, 1, 3)), 0.19)).statement
    const before = [await month(9), await month(10)]
    const { id } = await up(dte({ folio: 801, date: "2026-09-15", net: 100_000, vat: 19_000 }))
    for (const bad of ["2026-08", "2026-12"]) assert.equal((await actions.saveFiscalVat(id!, { period: bad, noVat: null })).ok, false)
    assert.ok((await actions.saveFiscalVat(id!, { period: "2026-10", noVat: null })).ok)
    assert.ok((await actions.approveFiscalDocument(id!, { mode: "PENDING", dueDate: "2026-12-30", items: [] })).ok)
    assert.equal((await actions.saveFiscalVat(id!, { period: "2026-09", noVat: null })).ok, false, "aprobado no se cambia")
    const doc = await db.taxDocument.findUniqueOrThrow({ where: { id } })
    assert.equal((await payables.deletePayable(doc.payableId!)).ok, false, "la deuda de un documento no se borra suelta")
    for (const amount of [50_000, 69_000]) assert.ok((await payables.markPayablePaid(doc.payableId!, { amount })).ok)
    const now = [await month(9), await month(10)]
    assert.deepEqual([now[0].vat.credit - before[0].vat.credit, now[1].vat.credit - before[1].vat.credit], [0, 19_000])
    assert.equal(now[0].profit - before[0].profit, -100_000, "el costo queda en la fecha de la factura")
    const year = await getYearSummary(A, 2026, 11, TZ, 0.19)
    assert.deepEqual([year.rows[8].s.vat.credit, year.rows[9].s.vat.credit], [now[0].vat.credit, now[1].vat.credit])
    const sep = await queries.getFiscalMonth(A, "2026-09", TZ)
    const oct = await queries.getFiscalMonth(A, "2026-10", TZ)
    assert.deepEqual(sep.elsewhere, [{ period: "2026-10", count: 1 }])
    assert.deepEqual([sep.docs.length, oct.totals.credit, oct.docs[0].issued, oct.docs[0].payment?.state, sep.looseExpenses.count], [0, 19_000, "2026-09", "pagada", 0])

    // Sin derecho a descontar: todo es costo y no suma IVA.
    const car = await up(dte({ folio: 802, date: "2026-10-05", net: 10_000, vat: 1900 }))
    for (const noVat of ["inventado", "constructor", "toString", "__proto__"]) assert.equal((await actions.saveFiscalVat(car.id!, { period: "2026-10", noVat })).ok, false, noVat)
    assert.ok((await actions.saveFiscalVat(car.id!, { period: "2026-10", noVat: "auto" })).ok)
    assert.ok((await actions.approveFiscalDocument(car.id!, { mode: "PAID", items: [] })).ok)
    const e = await db.taxDocument.findUniqueOrThrow({ where: { id: car.id }, include: { expense: true } })
    assert.deepEqual([e.expense?.amount, e.expense?.hasInvoice, (await queries.getFiscalMonth(A, "2026-10", TZ)).totals.credit], [11_900, false, 19_000])
    // El registro del SII dice que no se recupera, llegue antes o después del XML.
    const lost = `1;33;IVA no Recuperable;${SUP};P;803;10/10/2026;;;0;10000;0;1900;1;11900;0;`
    const x = await up(dte({ folio: 803, date: "2026-10-10" }))
    const name = "RCV_COMPRA_REGISTRO_76086428-5_202610.csv"
    await fiscal.importFile(ctx, name, rcv([lost]))
    await fiscal.importFile(ctx, name, rcv([lost.replace(";803;", ";804;")]))
    const y = await up(dte({ folio: 804, date: "2026-10-10" }))
    for (const i of [x.id, y.id]) {
      const d = await db.taxDocument.findUniqueOrThrow({ where: { id: i } })
      assert.deepEqual([d.source, d.vat, d.vatLost, d.fileId !== null], ["xml", 0, 1900, true])
    }
    assert.equal((await actions.saveFiscalVat(x.id!, { period: "2026-11", noVat: null })).ok, false, "el mes lo fija el registro")
  })

  test("nota de débito: suma a la deuda, se deshace al reabrir y no deja la factura suelta", async () => {
    const { id } = await up(dte({ folio: 810, date: "2026-08-03", net: 20_000, vat: 3800 }))
    assert.ok((await actions.approveFiscalDocument(id!, { mode: "PENDING", dueDate: "2026-08-30", items: [] })).ok)
    const ref = "<Referencia><NroLinRef>1</NroLinRef><TpoDocRef>33</TpoDocRef><FolioRef>810</FolioRef></Referencia>"
    const nd = await up(dte({ type: 56, folio: 5, date: "2026-08-10", net: 1000, vat: 190, ref }))
    const d = await queries.getFiscalDocument(A, nd.id!, TZ)
    assert.deepEqual([d!.discount?.debt, d!.orphanNote, d!.referenced?.id], [23_800, false, id])
    const add = { mode: "DISCOUNT" as const, linkId: d!.discount!.payableId, items: [] }
    assert.ok((await actions.approveFiscalDocument(nd.id!, add)).ok)
    const owed = async () => (await db.payable.findUniqueOrThrow({ where: { id: add.linkId } })).amount
    assert.equal(await owed(), 24_990)
    assert.equal((await actions.setFiscalStatus(id!, "REVIEW")).ok, false, "primero se reabre la nota")
    assert.ok((await actions.setFiscalStatus(nd.id!, "REVIEW")).ok)
    assert.equal(await owed(), 23_800)
    assert.ok((await actions.approveFiscalDocument(nd.id!, add)).ok)
    assert.ok((await payables.markPayablePaid(add.linkId)).ok)
    assert.equal((await actions.setFiscalStatus(nd.id!, "REVIEW")).ok, false, "ya se pagó")
    const invoice = await queries.getFiscalDocument(A, id!, TZ)
    assert.deepEqual([invoice!.notes.length, invoice!.payment?.state, invoice!.doc.payable?.payments.length], [1, "pagada", 1])
    const alone = await up(dte({ type: 61, folio: 77, date: "2026-08-12", ref: ref.replace("810", "999") }))
    assert.equal((await queries.getFiscalDocument(A, alone.id!, TZ))!.orphanNote, true)
  })

  test("no se anota dos veces, y avisa si parece repetido", async () => {
    const date = new Date("2026-07-10T15:00:00Z")
    const mine = await db.expense.create({ data: { businessId: A, description: "Harina", amount: 47_600, date } })
    const { id } = await up(dte({ folio: 820, date: "2026-07-11", net: 40_000, vat: 7600 }))
    for (const mode of ["PAID", "PENDING"] as const) assert.match((await actions.approveFiscalDocument(id!, { mode, dueDate: "2026-07-30", items: [] })).message ?? "", /Ya hay algo anotado/)
    assert.equal(await db.expense.count({ where: { businessId: A, amount: 47_600 } }), 1)
    assert.ok((await actions.approveFiscalDocument(id!, { mode: "LINK", linkKind: "expense", linkId: mine.id, items: [] })).ok)
    const twin = await up(dte({ folio: 821, date: "2026-07-11", net: 40_000, vat: 7600 }))
    assert.equal((await queries.getFiscalDocument(A, twin.id!, TZ))!.twins[0].id, id)
    assert.ok((await actions.approveFiscalDocument(twin.id!, { mode: "PAID", isNew: true, items: [] })).ok, "si la persona confirma que es otra, se anota")
  })

  test("productos a mano, stock que ya entró e historial de precios", async () => {
    const p = await db.product.create({ data: { businessId: A, name: "Queso", cost: 0, price: 5000, stock: 0, trackStock: true } })
    const rut = OTHER
    const buy = async (folio: number, date: string, net: number) => {
      const row = `1;33;Del Giro;${rut};Lácteos;${folio};${date};;;0;${net};${Math.round(net * 0.19)};0;;${Math.round(net * 1.19)};0;`
      await fiscal.importFile(ctx, "RCV_COMPRA_REGISTRO_76086428-5_202612.csv", rcv([row]))
      const doc = await db.taxDocument.findFirstOrThrow({ where: { businessId: A, folio: String(folio), partyRut: rut } })
      assert.ok((await actions.saveFiscalItems(doc.id, [{ description: "Queso laminado", quantity: 10, amount: net, exempt: false }])).ok)
      return doc.id
    }
    const approve = async (id: string, stock: boolean) => {
      const d = await queries.getFiscalDocument(A, id, TZ)
      assert.ok((await actions.approveFiscalDocument(id, { mode: "PAID", items: [{ id: d!.items[0].id, productId: p.id, factor: 1, stock, cost: false }] })).ok)
    }
    const one = await buy(1, "01/12/2026", 10_000)
    await approve(one, true)
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock, 10)
    const two = await buy(2, "10/12/2026", 12_000)
    const d = await queries.getFiscalDocument(A, two, TZ)
    assert.deepEqual([d!.arrivals.find((a) => a.productId === p.id)?.quantity, d!.lastPrices.find((x) => x.key === p.id)?.cost, d!.items[0].match?.productId], [10, 1190, p.id])
    await approve(two, false)
    const prices = await queries.purchasePrices(A, { rut })
    assert.deepEqual(prices.map((x) => x.entries.map((e) => e.unitCost)), [[1428, 1190]])
    assert.deepEqual(await queries.purchasePrices(B, { rut }), [])
    // Aplicado al inventario: sus líneas ya no se reescriben. Y el detalle del XML nunca.
    assert.ok((await actions.setFiscalStatus(one, "REVIEW")).ok)
    assert.equal((await actions.saveFiscalItems(one, [])).ok, false)
    const xml = await up(dte({ folio: 830, date: "2026-12-01", items: item("X", 1, 10_000) }))
    assert.equal((await actions.saveFiscalItems(xml.id!, [])).ok, false)
  })

  test("ventas: solo se vinculan, y conciliar une lo que calza sin dudas", async () => {
    const date = new Date("2026-11-20T15:00:00Z")
    const sale = await db.sale.create({ data: { businessId: A, total: 23_800, date, paymentMethod: "CASH", createdById: user } })
    const { id } = await up(dte({ folio: 1, from: OWN, to: SUP, net: 20_000, vat: 3800, date: "2026-11-21" }))
    assert.equal((await actions.approveFiscalDocument(id!, { mode: "PAID", items: [] })).ok, false)
    const loose = await db.expense.create({ data: { businessId: A, description: "Compra a mano", amount: 5950, date } })
    const buy = await up(dte({ folio: 107, net: 5000, vat: 950, date: "2026-11-19" }))
    const r = await actions.reconcileFiscalMonth("2026-11")
    assert.match(r.message ?? "", /2 documentos/)
    const [s, e] = await Promise.all([db.taxDocument.findUniqueOrThrow({ where: { id } }), db.taxDocument.findUniqueOrThrow({ where: { id: buy.id }, include: { expense: true } })])
    assert.deepEqual([s.saleId, e.expenseId, e.expense?.hasInvoice], [sale.id, loose.id, true])
    assert.match((await actions.reconcileFiscalMonth("2026-11")).message ?? "", /No hay parejas/)
  })

  test("foto sin IA: sirve el timbre; sin nada, se completa a mano y no se repite", async () => {
    const jpg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n, 1, 2, 3])
    const ted = (f: number, to = OWN) => `<TED><DD><RE>${SUP}</RE><TD>33</TD><F>${f}</F><FE>2026-11-03</FE><RR>${to}</RR><RSR>M</RSR><MNT>11900</MNT></DD></TED>`
    const s = await fiscal.importFile(ctx, "foto.jpg", jpg(1), ted(300))
    const doc = await db.taxDocument.findUniqueOrThrow({ where: { id: s.id } })
    assert.deepEqual([doc.source, doc.net, doc.vat, doc.stamped], ["timbre", 10_000, 1900, true])
    await assert.rejects(fiscal.importFile(ctx, "foto.jpg", jpg(2), ted(301, OTHER)), /77\.398\.220-1/)
    const m = await fiscal.importFile(ctx, "foto.jpg", jpg(3))
    assert.ok(m.warning)
    assert.equal(ai.calls.length, 0, "sin clave no se llama a nadie")
    assert.equal((await actions.approveFiscalDocument(m.id!, none)).ok, false)
    const data = { direction: "PURCHASE" as const, type: 33, folio: "300", partyRut: SUP, date: "2026-11-05", net: 100, exempt: 0, vat: 19, otherTax: 0, total: 119 }
    assert.match((await actions.updateFiscalDocument(m.id!, data)).message ?? "", /Ya tienes ese documento/)
    assert.ok((await actions.updateFiscalDocument(m.id!, { ...data, folio: "0302" })).ok)
    assert.ok((await actions.approveFiscalDocument(m.id!, none)).ok)
    assert.equal((await actions.updateFiscalDocument(m.id!, { ...data, folio: "303" })).ok, false)
  })

  test("IA: solo con clave y permiso, valida lo que responde y nunca aprueba sola", async () => {
    const pdf = (n: number) => Buffer.from(`%PDF-1.4 ${n}`)
    const answer = (o: object) => ({ stop_reason: "end_turn", content: [{ type: "thinking" }, { type: "text", text: JSON.stringify({ is_tax_document: true, more_documents: false, type: 33, folio: "0400", issuer_rut: "96.790.240-3", issuer_name: "Prov", receiver_rut: OWN, receiver_name: null, date: "2026-11-08", due_date: null, net: 10000, exempt: null, vat: 1900, other_taxes: null, total: 11900, items: [{ code: null, description: "Pan", quantity: 2, unit: null, amount: 10000, exempt: false }], ...o }) }] })
    process.env.ANTHROPIC_API_KEY = "clave-de-mentira"
    await fiscal.importFile(ctx, "a.pdf", pdf(0))
    assert.equal(ai.calls.length, 0, "el negocio no ha dado permiso")
    assert.ok((await actions.saveFiscalSettings({ taxId: OWN, ai: true })).ok)
    ai.body = answer({})
    const ok = await fiscal.importFile(ctx, "a.pdf", pdf(1))
    const doc = await db.taxDocument.findUniqueOrThrow({ where: { id: ok.id }, include: { items: true } })
    assert.deepEqual([doc.status, doc.source, doc.folio, doc.partyRut, doc.items.length, checkDocument(doc).level], ["REVIEW", "ia", "400", SUP, 1, "media"])
    assert.equal(ai.calls[0].url, "https://api.anthropic.com/v1/messages")
    const sent = String(ai.calls[0].init.body)
    assert.ok(!sent.includes(A) && !sent.includes("prueba.test"), "no se envían datos del negocio aparte del archivo")
    // Un total inventado no cuadra: queda bloqueado.
    ai.body = answer({ folio: "401", total: 99_999 })
    const bad = await fiscal.importFile(ctx, "a.pdf", pdf(2))
    assert.match((await actions.approveFiscalDocument(bad.id!, none)).message ?? "", /no suman/)
    for (const [n, body, status] of [[3, { stop_reason: "refusal", content: [] }, 200], [4, answer({ net: "mil" }), 200], [5, {}, 401], [6, {}, 529], [7, { stop_reason: "end_turn", content: [{ type: "text", text: "{" }] }, 200]] as const) {
      ai.body = body
      ai.status = status
      const r = await fiscal.importFile(ctx, "a.pdf", pdf(n))
      assert.ok(r.warning && r.id, `caso ${n}`)
    }
    ai.status = 200
    ai.calls = []
    ai.body = { stop_reason: "schema_enforcement_failed", content: [] }
    await fiscal.importFile(ctx, "a.pdf", pdf(8))
    assert.equal(ai.calls.length, 2, "un solo reintento")
  })

  test("otro negocio, un empleado o el plan Gratis no pueden nada", async () => {
    const { id } = await up(dte({ folio: 900 }))
    use(B)
    assert.equal(await queries.getFiscalDocument(B, id!, TZ), null)
    const data = { direction: "PURCHASE" as const, type: 33, folio: "1", partyRut: SUP, date: "2026-11-05", net: 100, exempt: 0, vat: 19, otherTax: 0, total: 119 }
    const all = () => Promise.all([actions.approveFiscalDocument(id!, { mode: "PAID", items: [] }), actions.setFiscalStatus(id!, "DISCARDED"), actions.deleteFiscalDocument(id!), actions.updateFiscalDocument(id!, data), actions.saveFiscalVat(id!, { period: "2026-11", noVat: null }), actions.saveFiscalItems(id!, [])])
    assert.ok((await all()).every((r) => !r.ok))
    const mine = await up(dte({ folio: 900, items: item("X", 1, 100) }))
    assert.equal(mine.created, 1, "el mismo folio en otro negocio es otro documento")
    const [product, expense] = await Promise.all([db.product.findFirstOrThrow({ where: { businessId: A } }), db.expense.findFirstOrThrow({ where: { businessId: A, amount: 11_900 } })])
    const line = (await queries.getFiscalDocument(B, mine.id!, TZ))!.items[0]
    assert.equal((await actions.approveFiscalDocument(mine.id!, { mode: "NONE", items: [{ id: line.id, productId: product.id, factor: 1, stock: true, cost: true }] })).ok, false)
    assert.equal((await actions.approveFiscalDocument(mine.id!, { mode: "LINK", linkKind: "expense", linkId: expense.id, items: [] })).ok, false)
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock, product.stock)
    for (const [role, plan] of [["EMPLOYEE", "PRO"], ...(BILLING_ENABLED ? [["OWNER", "FREE"]] : [])] as ["OWNER" | "EMPLOYEE", string][]) {
      use(A, role, plan)
      const extra = await Promise.all([actions.reconcileFiscalMonth("2026-11"), actions.saveReceipts({ month: "2026-11", receipts: 1, receiptsExempt: 0 }), actions.saveFiscalSettings({ taxId: SUP })])
      assert.ok([...(await all()), ...extra].every((r) => !r.ok), role)
    }
    use(A)
    assert.equal((await db.taxDocument.findUniqueOrThrow({ where: { id } })).status, "REVIEW")
    // Eliminar: no lo aprobado, y se lleva su archivo.
    const { fileId } = await db.taxDocument.findUniqueOrThrow({ where: { id } })
    assert.ok((await actions.approveFiscalDocument(id!, none)).ok)
    assert.equal((await actions.deleteFiscalDocument(id!)).ok, false)
    assert.ok((await actions.setFiscalStatus(id!, "REVIEW")).ok)
    assert.ok((await actions.deleteFiscalDocument(id!)).ok)
    assert.equal(await db.taxFile.count({ where: { id: fileId! } }), 0)
  })
})
