// Códigos de barras y lectores USB o Bluetooth: comparación exacta, ceros de adelante y cómo se reconoce una lectura.
// Correr con:  npm run test:codigos

import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { checkDigitProblem, cleanCode, cleanCodes, codeKey, codeVariants, findByCode } from "@/lib/barcodes"
import { scanTracker } from "@/lib/scan"
import { findScaleItem, readScaleConfig } from "@/lib/scale"

describe("códigos", () => {
  test("los ceros de adelante se conservan, y EAN-13 y UPC-A del mismo producto calzan", () => {
    const products = [{ id: "a", codes: ["0012345678905"] }, { id: "b", codes: ["7801234567894"] }, { id: "c", codes: ["BEB-001"] }]
    assert.equal(findByCode(products, "012345678905")?.id, "a")
    assert.equal(findByCode(products, "0012345678905")?.id, "a")
    assert.equal(findByCode(products, "00012345678905")?.id, "a")
    assert.equal(findByCode(products, " 7801234567894\r\n")?.id, "b")
    assert.equal(findByCode(products, "beb-001")?.id, "c")
    // Exacto: un pedazo del código no basta.
    assert.equal(findByCode(products, "780123456789"), undefined)
    assert.equal(findByCode(products, "BEB-00"), undefined)
    assert.equal(findByCode(products, ""), undefined)
    assert.equal(codeKey("0012345678905"), "012345678905")
    assert.deepEqual(cleanCodes(["0012345678905", "012345678905", " 00123 ", "00123"]), ["0012345678905", "00123"])
    assert.deepEqual(codeVariants("012345678905").sort(), ["0012345678905", "00012345678905", "012345678905"].sort())
    assert.equal(cleanCode("\u200b7801\t"), "7801")
  })
  test("dígito verificador: avisa los EAN y UPC mal escritos, no los códigos propios", () => {
    for (const ok of ["7801234567894", "012345678905", "96385074", "BEB-001", "123", "00012345678905"]) assert.equal(checkDigitProblem(ok), null, ok)
    for (const bad of ["7801234567891", "012345678904", "96385075"]) assert.match(checkDigitProblem(bad) ?? "", /mal escrito/, bad)
  })
})

describe("etiquetas de balanza", () => {
  const products = [
    { id: "queso", codes: ["1234"], price: 8000, saleUnit: "kg" },
    { id: "pan", codes: ["01235"], price: 2500, saleUnit: "kg" },
    { id: "bebida", codes: ["7801234567894"], price: 1000, saleUnit: "u" },
  ]
  const weight = readScaleConfig({ prefix: "2", codeLength: 5, value: "weight" })
  test("peso: producto por su código de balanza y la cantidad en kilos", () => {
    assert.deepEqual(findScaleItem(products, "2012340003502", weight), { product: products[0], quantity: 0.35 })
    assert.equal(findScaleItem(products, "2012340003518", weight), null, "dígito verificador malo")
    assert.equal(findScaleItem(products, "2012340003502", null), null, "sin configurar")
    assert.equal(findScaleItem(products, "7801234567894", weight), null, "otro prefijo")
  })
  test("precio: la cantidad sale del precio por kilo; prefijo de dos dígitos", () => {
    const price = readScaleConfig({ prefix: "20", codeLength: 5, value: "price" })
    assert.deepEqual(findScaleItem(products, "2001234003506", price), { product: products[0], quantity: 0.044 })
    assert.equal(findScaleItem(products, "2012340035008", readScaleConfig({ prefix: "2", codeLength: 5, value: "price" }))?.quantity, 0.438)
  })
  test("formatos fuera de lo que imprime una balanza no se aceptan", () => {
    assert.equal(readScaleConfig({ prefix: "29", codeLength: 7, value: "weight" }), null)
    assert.equal(readScaleConfig({ prefix: "3", codeLength: 5, value: "weight" }), null)
  })
})

describe("lector", () => {
  const feed = (keys: string, gap: number, end = "Enter", target: unknown = "campo") => {
    const track = scanTracker()
    let t = 1000
    let out: string | null = null
    for (const key of [...keys, end]) {
      out = track({ key, timeStamp: (t += gap), target, isTrusted: true })
    }
    return out
  }
  test("una lectura rápida que termina en Enter o Tab es un código", () => {
    assert.equal(feed("7801234567894", 8), "7801234567894")
    assert.equal(feed("0012345678905", 15, "Tab"), "0012345678905")
    assert.equal(feed("BEB-001", 20), "BEB-001")
  })
  test("lo que se escribe a mano, muy corto, o con atajos, no lo es", () => {
    assert.equal(feed("7801234567894", 90), null)
    assert.equal(feed("123", 5), null)
    const track = scanTracker()
    for (const [i, key] of [..."78012345"].entries()) track({ key, timeStamp: 1000 + i * 5, target: "x", isTrusted: true })
    assert.equal(track({ key: "Enter", timeStamp: 1040, target: "x", isTrusted: true, ctrlKey: true }), null)
    // Si la lectura se corta (otra tecla mucho después), parte de nuevo.
    const t2 = scanTracker()
    for (const [i, key] of [..."7801"].entries()) t2({ key, timeStamp: 1000 + i * 5, target: "x", isTrusted: true })
    t2({ key: "2", timeStamp: 3000, target: "x", isTrusted: true })
    assert.equal(t2({ key: "Enter", timeStamp: 3005, target: "x", isTrusted: true }), null)
    // Eventos inventados por la página no cuentan.
    const t3 = scanTracker()
    for (const [i, key] of [..."78012345"].entries()) t3({ key, timeStamp: 1000 + i * 5, target: "x", isTrusted: false })
    assert.equal(t3({ key: "Enter", timeStamp: 1045, target: "x", isTrusted: true }), null)
  })
})
