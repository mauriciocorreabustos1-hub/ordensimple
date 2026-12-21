// Pruebas de la caja: pago dividido, precio por mayor, cambios y ventas en espera. Las acciones corren de verdad
// contra la base LOCAL (se niegan a correr contra otra) y dejan todo como estaba al terminar.
// Correr con:  npm run test:caja

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { db } from "@/lib/db"
import { addDays, dateKeyToUtc, toDateKey } from "@/lib/dates"
import { dropHeld, heldSales, holdSale, MAX_HELD } from "@/lib/held-sales"
import { can, type Permission } from "@/lib/roles"
import { applyMoves, paymentText, splitError } from "@/lib/split-payment"
import { unitPriceFor } from "@/lib/wholesale"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"

describe("cuentas", () => {
  test("una división válida deja algo para el medio principal", () => {
    assert.equal(splitError(1000, "CASH", []), null)
    assert.equal(splitError(1000, "CASH", [{ method: "DEBIT", amount: 400 }]), null)
    assert.ok(splitError(1000, "CASH", [{ method: "DEBIT", amount: 1000 }]))
    assert.ok(splitError(1000, "CASH", [{ method: "CASH", amount: 100 }]))
    assert.ok(splitError(1000, "CASH", [{ method: "DEBIT", amount: 0 }]))
    assert.ok(splitError(1000, "CASH", [{ method: "FIADO", amount: 100 }]))
    assert.equal(paymentText(1000, "CASH", [{ method: "DEBIT", amount: 400 }], String), "Efectivo 600 + Débito 400")
  })
  test("mover las partes no cambia el total", () => {
    const rows = applyMoves([{ method: "CASH", total: 1000, count: 1 }], [{ from: "CASH", to: "DEBIT", amount: 400, count: 1 }])
    assert.deepEqual(rows, [{ method: "CASH", total: 600, count: 1 }, { method: "DEBIT", total: 400, count: 1 }])
  })
  test("precio por mayor desde la cantidad, o siempre para un mayorista", () => {
    const p = { price: 1000, wholesalePrice: 800, wholesaleMin: 6 }
    assert.deepEqual([unitPriceFor(p, 5), unitPriceFor(p, 6), unitPriceFor(p, 1, true)], [1000, 800, 800])
    assert.equal(unitPriceFor({ price: 1000, wholesalePrice: 800 }, 99), 1000)
    assert.equal(unitPriceFor({ price: 700, wholesalePrice: 800, wholesaleMin: 1 }, 5), 700)
    assert.equal(unitPriceFor({ price: 1000 }, 99, true), 1000)
  })
  test("las ventas en espera son de cada negocio y tienen un máximo", () => {
    const data = new Map<string, string>()
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } })
    const held = (id: string, businessId: string) => ({ id, businessId, savedAt: "", customerName: "", total: 1, lines: [] })
    assert.ok(holdSale(held("1", "a")))
    assert.ok(holdSale(held("2", "b")))
    assert.deepEqual(heldSales("a").map((h) => h.id), ["1"])
    dropHeld("1")
    assert.deepEqual([heldSales("a").length, heldSales("b").length], [0, 1])
    for (let i = 0; i < MAX_HELD; i++) holdSale(held(`x${i}`, "a"))
    assert.equal(holdSale(held("extra", "a")), false)
    data.set("ventas-en-espera:v1", "roto")
    assert.deepEqual(heldSales("a"), [])
  })
})

describe("acciones contra la base local", () => {
  const tag = randomUUID().slice(0, 8)
  const userId = `prueba-caja-${tag}`
  let a = ""
  let b = ""
  let ctx: BusinessContext
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError()
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })

  const as = async (businessId: string, role: "OWNER" | "EMPLOYEE" = "OWNER") => {
    const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, include: { settings: true } })
    ctx = { user: { id: userId, name: "Prueba" }, businessId, business, role, settings: business.settings, timezone: TZ, currency: "CLP" } as unknown as BusinessContext
  }
  const today = toDateKey(new Date(), TZ)
  const from = dateKeyToUtc(today, TZ)
  const to = addDays(from, 1, TZ)
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const product = (name: string, data: object = {}) => db.product.create({ data: { businessId: a, name, price: 1000, cost: 400, stock: 100, ...data } })
  /** Lo que dice la caja del día en cada parte de la app: tienen que coincidir. */
  const till = async () => {
    const { getCashDay, getCashWindow } = await import("@/server/queries/cash")
    const { getReport } = await import("@/server/queries/reports")
    const [day, window, report] = await Promise.all([getCashDay(a, TZ, today), getCashWindow(a, from, to), getReport(a, from, to, TZ)])
    assert.equal(window.cashSales, day.cashSales)
    const by = Object.fromEntries(Object.entries(day.salesBy).map(([k, v]) => [k, v!.total]))
    assert.deepEqual(Object.fromEntries(report.payments.map((p) => [p.method, p.total])), by)
    assert.equal(Object.values(by).reduce((s, n) => s + n, 0), day.salesTotal)
    return { by, day }
  }

  before(async () => {
    await db.user.create({ data: { id: userId, name: "Prueba", email: `${userId}@ordensimple.test`, emailVerified: true } })
    const plan = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), onboardingCompleted: true, settings: { create: { cardFeeDebit: 1, cardFeeCredit: 2 } } }
    a = (await db.business.create({ data: { name: "Caja A", ...plan, members: { create: { userId, role: "OWNER" } } } })).id
    b = (await db.business.create({ data: { name: "Caja B", ...plan } })).id
    await as(a)
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  })

  test("pago dividido: cada parte llega a su medio en caja, reportes, flujo, comisión y banco", async () => {
    const sales = await import("@/server/actions/sales")
    const { cardFeesBetween } = await import("@/server/queries/card-fees")
    const { getCashFlow } = await import("@/server/queries/cashflow")
    const { getReconciliation } = await import("@/server/queries/deposits")
    const { seriesBetween } = await import("@/server/queries/aggregates")
    const quick = { amount: 10_000, date: today, paymentMethod: "CASH" as const }
    assert.equal((await sales.createQuickSale({ ...quick, split: [{ method: "DEBIT", amount: 10_000 }] })).ok, false)
    const clientId = `prueba-${tag}`
    const r = await sales.createQuickSale({ ...quick, clientId, split: [{ method: "DEBIT", amount: 4000 }, { method: "TRANSFER", amount: 1000 }] })
    ok(r)
    // Reintento de una venta guardada sin internet: no se duplica ni la venta ni sus partes.
    ok(await sales.createQuickSale({ ...quick, clientId, split: [{ method: "DEBIT", amount: 4000 }, { method: "TRANSFER", amount: 1000 }] }))
    assert.deepEqual((await till()).by, { CASH: 5000, DEBIT: 4000, TRANSFER: 1000 })
    assert.equal(await cardFeesBetween(a, from, to), 40)
    assert.equal((await seriesBetween(a, from, to, TZ, "day")).expenses.get(today), 40)
    const flow = await getCashFlow(a, from, to, TZ)
    assert.deepEqual(flow.byMethod.map((m) => m.total), [5000, 4000, 1000])
    const { rows } = await getReconciliation(a, from, to)
    assert.deepEqual(rows.map((x) => x.missing).filter(Boolean).sort((x, y) => x - y), [1000, 3960])

    const saleId = (r.ok && r.data?.saleId) || ""
    // Editar sin mandar las partes las conserva; si ya no caben, avisa en vez de perderlas.
    ok(await sales.updateQuickSale(saleId, { ...quick, amount: 12_000 }))
    assert.deepEqual((await till()).by, { CASH: 7000, DEBIT: 4000, TRANSFER: 1000 })
    assert.equal((await sales.updateQuickSale(saleId, { ...quick, amount: 5000 })).ok, false)
    ok(await sales.updateQuickSale(saleId, { ...quick, split: [] }))
    assert.deepEqual((await till()).by, { CASH: 10_000 })
    ok(await sales.deleteSale(saleId))
    assert.equal(await db.salePayment.count({ where: { saleId } }), 0)
  })

  test("fiado con una parte pagada: debe solo el resto, y se borra con la venta", async () => {
    const sales = await import("@/server/actions/sales")
    const { getCustomerBalance } = await import("@/server/queries/fiado")
    const r = await sales.createQuickSale({ amount: 9000, date: today, paymentMethod: "FIADO", customerName: "Rosa", split: [{ method: "CASH", amount: 2000 }] })
    ok(r)
    const saleId = (r.ok && r.data?.saleId) || ""
    const rosa = await db.customer.findFirstOrThrow({ where: { businessId: a, name: "Rosa" } })
    assert.equal(await getCustomerBalance(a, rosa.id), 7000)
    const { day } = await till()
    assert.equal(day.cashPayments, 2000)
    ok(await sales.updateQuickSale(saleId, { amount: 9000, date: today, paymentMethod: "CASH", customerName: "Rosa" }))
    assert.equal(await getCustomerBalance(a, rosa.id), 0)
    assert.equal((await till()).day.cashPayments, 0)
    ok(await sales.updateQuickSale(saleId, { amount: 9000, date: today, paymentMethod: "FIADO", customerName: "Rosa", split: [{ method: "DEBIT", amount: 500 }] }))
    assert.equal(await getCustomerBalance(a, rosa.id), 8500)
    ok(await sales.deleteSale(saleId))
    assert.equal(await db.customerPayment.count({ where: { businessId: a } }), 0)
  })

  test("un empleado cobra el precio por mayor solo cuando corresponde", async () => {
    const sales = await import("@/server/actions/sales")
    const vela = await product("Vela", { wholesalePrice: 800, wholesaleMin: 6 })
    await db.customer.create({ data: { businessId: a, name: "Almacén Sur", wholesale: true } })
    await as(a, "EMPLOYEE")
    const sell = (quantity: number, unitPrice: number, customerName?: string) =>
      sales.createSale({ items: [{ productId: vela.id, description: "Vela", quantity, unitPrice }], date: today, paymentMethod: "CASH", customerName })
    assert.equal((await sell(5, 800)).ok, false)
    ok(await sell(6, 800))
    ok(await sell(1, 800, "almacén sur"))
    assert.equal((await sell(6, 700)).ok, false)
    await as(a)
    const products = await import("@/server/actions/products")
    const form = { name: "Vela", cost: 400, price: 1000, stock: 93, minStock: 0, trackStock: true, active: true }
    assert.equal((await products.updateProduct(vela.id, { ...form, wholesalePrice: 1000 })).ok, false)
    // Si la pantalla no manda el precio por mayor, no se toca; en 0 se quita.
    ok(await products.updateProduct(vela.id, form))
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: vela.id } })).wholesalePrice, 800)
    ok(await products.updateProduct(vela.id, { ...form, wholesalePrice: 0, wholesaleMin: 6 }))
    const after = await db.product.findUniqueOrThrow({ where: { id: vela.id } })
    assert.deepEqual([after.wholesalePrice, after.wholesaleMin], [null, null])
  })

  test("cambio: mueve el stock de los dos y en la caja solo la diferencia", async () => {
    const sales = await import("@/server/actions/sales")
    const returns = await import("@/server/actions/returns")
    const [azul, roja] = [await product("Polera azul", { stock: 10 }), await product("Polera roja", { price: 1500, stock: 10 })]
    const before = (await till()).by.CASH ?? 0
    ok(await sales.createSale({ items: [{ productId: azul.id, description: "Polera azul", quantity: 2, unitPrice: 1000 }], date: today, paymentMethod: "CASH" }))
    const sale = await db.sale.findFirstOrThrow({ where: { businessId: a, items: { some: { productId: azul.id } } }, include: { items: true } })
    const input = {
      saleId: sale.id,
      items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
      reason: "Otro color",
      refundMethod: "CASH" as const,
      restock: true,
      newItems: [{ productId: roja.id, quantity: 1 }],
      difference: 500,
    }
    assert.equal((await returns.exchangeSale({ ...input, difference: 400 })).ok, false)
    assert.equal((await returns.exchangeSale({ ...input, refundMethod: "FIADO" })).ok, false)
    await as(a, "EMPLOYEE")
    assert.equal((await returns.exchangeSale(input)).ok, false)
    await as(b)
    assert.equal((await returns.exchangeSale(input)).ok, false)
    await as(a)
    ok(await returns.exchangeSale(input))
    const stock = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock
    assert.deepEqual([await stock(azul.id), await stock(roja.id)], [9, 9])
    assert.equal((await till()).by.CASH, before + 2500)
    // Queda una por devolver: dos cambios a la vez no pueden usar la misma.
    const both = await Promise.all([returns.exchangeSale(input), returns.exchangeSale(input)])
    assert.equal(both.filter((r) => r.ok).length, 1)
    assert.deepEqual([await stock(azul.id), await stock(roja.id)], [10, 8])
  })

  test("otro negocio no puede editar ni ver las partes", async () => {
    const sales = await import("@/server/actions/sales")
    const { splitMoves } = await import("@/server/split-payment")
    const r = await sales.createQuickSale({ amount: 3000, date: today, paymentMethod: "CASH", split: [{ method: "DEBIT", amount: 1000 }] })
    ok(r)
    const saleId = (r.ok && r.data?.saleId) || ""
    await as(b)
    assert.equal((await sales.updateQuickSale(saleId, { amount: 1, date: today, paymentMethod: "CASH", split: [] })).ok, false)
    assert.equal((await sales.getSaleReceipt(saleId)).ok, false)
    assert.deepEqual(await splitMoves(b, from, to), [])
    assert.equal(await db.salePayment.count({ where: { saleId } }), 1)
  })
})
