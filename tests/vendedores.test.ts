// Pruebas del programa de vendedores: códigos, comisión, descuento del primer mes y estado de cada comisión.
// Correr con:  npm run test:vendedores

import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { chargeKey, commissionFor, commissionState, firstMonthAmount, normalizeSellerCode, SELLER_CODE_RE, sellerCodeFrom } from "@/lib/sellers"

describe("códigos de vendedor", () => {
  test("se arman con el nombre, sin tildes ni símbolos", () => {
    assert.equal(sellerCodeFrom("María José Soto"), "maria-jose-soto")
    assert.equal(sellerCodeFrom("  Ñandú & Cía.  "), "nandu-cia")
    assert.ok(SELLER_CODE_RE.test(sellerCodeFrom("Pedro Pérez")))
  })
  test("lo que escribe el cliente se normaliza", () => {
    assert.equal(normalizeSellerCode("  Maria-Soto "), "maria-soto")
    assert.equal(SELLER_CODE_RE.test("ab"), false)
    assert.equal(SELLER_CODE_RE.test("../admin"), false)
    assert.equal(SELLER_CODE_RE.test("maria soto"), false)
  })
})

describe("comisión", () => {
  test("30 % de $6.990 son $2.097", () => assert.equal(commissionFor(6990, 30), 2097))
  test("se calcula sobre lo que realmente pagó (primer mes con descuento)", () => {
    const first = firstMonthAmount(6990, 50)
    assert.equal(first, 3495)
    assert.equal(commissionFor(first, 30), 1049)
  })
  test("sin descuento, el primer mes es el precio normal", () => assert.equal(firstMonthAmount(6990, 0), 6990))
  test("el descuento nunca deja el cobro en cero", () => assert.equal(firstMonthAmount(1, 90), 1))
})

describe("estado de la comisión", () => {
  const now = new Date("2026-12-15T12:00:00Z")
  test("en espera hasta que pasa el plazo", () => assert.equal(commissionState({ status: "PENDING", availableAt: new Date("2026-12-20T00:00:00Z") }, now), "PENDING"))
  test("por pagar cuando pasó el plazo", () => assert.equal(commissionState({ status: "PENDING", availableAt: new Date("2026-12-10T00:00:00Z") }, now), "AVAILABLE"))
  test("pagada y anulada se mantienen", () => {
    assert.equal(commissionState({ status: "PAID", availableAt: new Date(0) }, now), "PAID")
    assert.equal(commissionState({ status: "VOID", availableAt: new Date(0) }, now), "VOID")
  })
  test("un cobro por suscripción y día", () => {
    assert.equal(chargeKey("sub1", new Date("2026-12-01T10:00:00Z")), chargeKey("sub1", new Date("2026-12-01T20:00:00Z")))
    assert.notEqual(chargeKey("sub1", new Date("2026-12-01T10:00:00Z")), chargeKey("sub1", new Date("2027-01-01T10:00:00Z")))
  })
})
