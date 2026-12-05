// Pruebas de las calculadoras públicas de IVA y comisión de tarjetas.
// Correr con:  npm run test:calculadoras

import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { addVat, cardFee, chargeToReceive, splitGross } from "@/lib/public-calculators"

describe("IVA", () => {
  test("quitar el IVA divide por 1,19", () => assert.deepEqual(splitGross(11_900), { net: 10_000, vat: 1_900, gross: 11_900 }))
  test("agregar el IVA multiplica por 1,19", () => assert.deepEqual(addVat(25_000), { net: 25_000, vat: 4_750, gross: 29_750 }))
  test("neto + IVA siempre suma el total", () => {
    for (const g of [1, 99, 1_190, 7_777, 123_457]) {
      const r = splitGross(g)
      assert.equal(r.net + r.vat, g)
    }
  })
})

describe("comisión de tarjetas", () => {
  test("2,5 % + IVA sobre $20.000", () => {
    const r = cardFee(20_000, 2.5, true)
    assert.equal(r.fee, 500)
    assert.equal(r.feeVat, 95)
    assert.equal(r.received, 19_405)
  })
  test("sin IVA en la comisión", () => assert.equal(cardFee(50_000, 3, false).received, 48_500))
  test("a cuánto cobrar para que llegue el monto completo", () => {
    const charge = chargeToReceive(20_000, 2.5, true)!
    assert.ok(cardFee(charge, 2.5, true).received >= 20_000)
    assert.ok(cardFee(charge - 1, 2.5, true).received < 20_000)
  })
  test("comisión imposible", () => assert.equal(chargeToReceive(1_000, 100, true), null))
})
