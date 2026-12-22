// Pruebas de compras, combos, variantes, transformación, abonos y conciliación: primero las cuentas y después las
// acciones de verdad contra la base LOCAL (se niegan a correr contra otra), que dejan todo como estaba al terminar.
// Correr con:  npm run test:compras

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { payableAging, receivableAging } from "@/lib/aging"
import { availableStock } from "@/lib/combos"
import { db } from "@/lib/db"
import { startOfMonth, toDateKey } from "@/lib/dates"
import { reconcileDeposits } from "@/lib/deposits"
import { previousPeriod } from "@/lib/period"
import { cashRiskAlert, idleStockAlerts } from "@/lib/radar"
import { daysOfStock, suggestedOrder } from "@/lib/restock"
import { parseOrigin } from "@/lib/signup-source"
import { transform } from "@/lib/transformation"
import { can, type Permission } from "@/lib/roles"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"

describe("cuánto pedir", () => {
  const p = { stock: 10, minStock: 5, sold30: 60, saleUnit: "u" }
  test("cubre dos semanas más el mínimo, menos lo que queda y lo que viene", () => {
    assert.equal(daysOfStock(p), 5)
    assert.equal(suggestedOrder(p), 23)
    assert.equal(suggestedOrder(p, 23), 0)
  })
  test("no sugiere si alcanza, ni inventa cantidades sin ventas ni mínimo", () => {
    assert.equal(suggestedOrder({ ...p, stock: 200 }), 0)
    assert.equal(suggestedOrder({ stock: 0, minStock: 0, sold30: 0, saleUnit: "u" }), 0)
  })
  test("por kilo pide con decimales", () => assert.equal(suggestedOrder({ stock: 0, minStock: 0, sold30: 3, saleUnit: "kg" }), 1.4))
})

describe("transformación", () => {
  test("calcula merma, rendimiento y reparte todo el costo según el precio", () => {
    const r = transform({ quantity: 10, unit: "kg", unitCost: 5000 }, [{ quantity: 6, unit: "kg", price: 10_000 }, { quantity: 2, unit: "kg", price: 5000 }])
    assert.ok(r.ok)
    assert.equal(r.waste, 2)
    assert.equal(r.yieldRatio, 0.8)
    assert.equal(r.cost, 50_000)
    assert.ok(Math.abs(6 * r.unitCosts[0] + 2 * r.unitCosts[1] - 50_000) < 10)
    assert.ok(Math.abs(r.unitCosts[0] - 2 * r.unitCosts[1]) <= 1)
  })
  test("no se obtiene más de lo que se usó", () => assert.equal(transform({ quantity: 1, unit: "kg", unitCost: 1 }, [{ quantity: 1.001, unit: "kg", price: 1 }]).ok, false))
  test("en otra medida, la merma se escribe", () => {
    const r = transform({ quantity: 5, unit: "kg", unitCost: 1000 }, [{ quantity: 20, unit: "u", price: 500 }], 0.5)
    assert.ok(r.ok && r.waste === 0.5 && r.unitCosts[0] === 250)
  })
})

describe("cuentas", () => {
  test("antigüedad de deudas", () => {
    assert.deepEqual(receivableAging([{ amount: 1, days: 30 }, { amount: 2, days: 31 }, { amount: 4, days: 61 }]).map((b) => b.total), [1, 2, 4])
    assert.deepEqual(payableAging([{ amount: 1, days: -1 }, { amount: 2, days: 0 }, { amount: 4, days: 8 }]).map((b) => b.total), [1, 2, 4])
  })
  test("un combo alcanza para lo que permita el producto más escaso", () => {
    const item = (quantity: number, stock: number, trackStock = true) => ({ quantity, product: { stock, trackStock } })
    assert.equal(availableStock({ trackStock: false, stock: 0, comboItems: [item(2, 7), item(1, 10)] }), 3)
    assert.equal(availableStock({ trackStock: false, stock: 0, comboItems: [item(1, 0, false)] }), null)
  })
  test("compara los mismos días del mes anterior", () => {
    const now = new Date("2026-12-20T15:00:00Z")
    const prev = previousPeriod(startOfMonth(now, TZ), new Date("2026-12-21T03:00:00Z"), TZ, now)
    assert.equal(toDateKey(prev.from, TZ), "2026-11-01")
    assert.equal(prev.to.toISOString(), "2026-11-20T15:00:00.000Z")
  })
  test("concilia descontando la comisión de la tarjeta", () => {
    const [card, transfer] = reconcileDeposits([{ method: "DEBIT", total: 1000 }, { method: "TRANSFER", total: 500 }, { method: "CASH", total: 9 }], 30, [{ channel: "CARD", amount: 900 }])
    assert.equal(card.missing, 70)
    assert.equal(transfer.missing, 500)
  })
  test("avisa de stock parado y de semanas en que no alcanza, y no de lo recién agregado", () => {
    const item = { name: "Vela", stock: 10, sold30: 0, cost: 1000, age: 60 }
    assert.equal(idleStockAlerts([item], "CLP")[0].amount, 10_000)
    assert.equal(idleStockAlerts([{ ...item, age: 5 }], "CLP").length, 0)
    assert.equal(idleStockAlerts([{ ...item, sold30: 1 }], "CLP")[0].id, "exceso-stock")
    assert.equal(cashRiskAlert(100, 100, "CLP"), null)
    assert.equal(cashRiskAlert(150, 100, "CLP")?.amount, 50)
  })
  test("reconoce las visitas que llegan desde asistentes con IA", () => {
    const from = (source: string, referrer: string) => parseOrigin(`os_origen=${[source, "", "", referrer].map(encodeURIComponent).join("|")}`)?.signupSource
    assert.equal(from("chatgpt.com", ""), "chatgpt")
    assert.equal(from("", "chatgpt.com"), "chatgpt")
    assert.equal(from("", "gemini.google.com"), "gemini")
    assert.equal(from("", "www.google.cl"), "google")
    assert.equal(from("instagram", ""), "instagram")
  })
})

describe("acciones contra la base local", () => {
  const tag = randomUUID().slice(0, 8)
  const userId = `prueba-compras-${tag}`
  let a = ""
  let b = ""
  let ctx: BusinessContext
  // Solo se reemplaza quién está conectado (la sesión necesita un navegador); permisos, plan y consultas son los de verdad.
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError()
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })

  const as = async (businessId: string, role: "OWNER" | "EMPLOYEE" = "OWNER") => {
    const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, include: { settings: true } })
    ctx = {
      user: { id: userId, name: "Prueba" },
      businessId,
      business,
      role,
      settings: { chargesVat: false, employeesProductsOnly: true, ...business.settings },
      timezone: TZ,
      currency: "CLP",
    } as unknown as BusinessContext
  }
  const base = { cost: 0, price: 1000, stock: 0, minStock: 0, trackStock: true, active: true }
  const get = (name: string) => db.product.findFirstOrThrow({ where: { businessId: a, name } })
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const today = toDateKey(new Date(), TZ)

  before(async () => {
    await db.user.create({ data: { id: userId, name: "Prueba", email: `${userId}@ordensimple.test`, emailVerified: true } })
    const plan = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), onboardingCompleted: true, settings: { create: {} } }
    a = (await db.business.create({ data: { name: "Compras A", ...plan, members: { create: { userId, role: "OWNER" } } } })).id
    b = (await db.business.create({ data: { name: "Compras B", ...plan } })).id
    await as(a)
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  })

  test("códigos: se guardan con sus ceros y no se repiten, aunque vengan como EAN-13 o UPC-A", async () => {
    const products = await import("@/server/actions/products")
    ok(await products.createProduct({ ...base, name: "Galletas", codes: ["0012345678905", "  GAL-01\t"] }))
    const galletas = await db.product.findFirstOrThrow({ where: { businessId: a, name: "Galletas" }, include: { barcodes: true } })
    assert.deepEqual([galletas.sku, galletas.barcodes.map((x) => x.code)], ["0012345678905", ["GAL-01"]])
    for (const code of ["012345678905", "00012345678905", "gal-01"]) {
      const r = await products.createProduct({ ...base, name: `Otra ${code}`, codes: [code] })
      assert.equal(r.ok, false, code)
      assert.match(r.message ?? "", /ya está en el producto "Galletas"/)
    }
    // El mismo producto puede volver a guardarse con sus códigos.
    ok(await products.updateProduct(galletas.id, { ...base, name: "Galletas", codes: ["0012345678905", "GAL-01"] }))
    await as(b)
    ok(await products.createProduct({ ...base, name: "Galletas de otro negocio", codes: ["012345678905"] }))
    await as(a)
  })

  test("combos: venden, devuelven y anulan el stock de lo que traen", async () => {
    const products = await import("@/server/actions/products")
    const sales = await import("@/server/actions/sales")
    const returns = await import("@/server/actions/returns")
    ok(await products.createProduct({ ...base, name: "Pan", cost: 100, stock: 20 }))
    ok(await products.createProduct({ ...base, name: "Queso", cost: 4000, price: 8000, stock: 2, saleUnit: "kg" }))
    const [pan, queso] = [await get("Pan"), await get("Queso")]
    ok(await products.createProduct({ ...base, name: "Once", price: 3000, combo: [{ productId: pan.id, quantity: 4 }, { productId: queso.id, quantity: 0.25 }] }))
    const once = await get("Once")
    assert.equal(once.cost, 1400)
    const sold = await sales.createSale({ items: [{ productId: once.id, description: "Once", quantity: 2, unitPrice: 3000 }], date: today, paymentMethod: "CASH" })
    ok(sold)
    assert.equal((await get("Pan")).stock, 12)
    assert.equal((await get("Queso")).stock, 1.5)
    const sale = await db.sale.findFirstOrThrow({ where: { businessId: a }, include: { items: true } })
    assert.equal(sale.items[0].unitCost, 1400)
    ok(await returns.requestReturn({ saleId: sale.id, items: [{ saleItemId: sale.items[0].id, quantity: 1 }], reason: "Se arrepintió", refundMethod: "CASH", restock: true }))
    assert.equal((await get("Pan")).stock, 16)
    assert.equal((await get("Queso")).stock, 1.75)
    const second = await sales.createSale({ items: [{ productId: once.id, description: "Once", quantity: 3, unitPrice: 3000 }], date: today, paymentMethod: "CASH" })
    assert.ok(second.ok && second.data)
    assert.equal((await get("Queso")).stock, 1)
    ok(await sales.deleteSale(second.data.saleId))
    assert.deepEqual([(await get("Pan")).stock, (await get("Queso")).stock], [16, 1.75])
    assert.equal((await products.deleteProduct(pan.id)).ok, false)
    // Al cambiar el costo de lo que trae, cambia el del combo.
    ok(await products.updateProduct(pan.id, { ...base, name: "Pan", cost: 200, stock: 16 }))
    assert.equal((await get("Once")).cost, 1800)
    assert.equal(await db.priceChange.count({ where: { businessId: a, productId: pan.id } }), 1)
  })

  test("variantes: un producto por talla, con su stock, y el precio se pasa a todas", async () => {
    const products = await import("@/server/actions/products")
    ok(await products.createProduct({ ...base, name: "Polera", price: 9000, cost: 4000, variants: [{ name: "S", stock: 3 }, { name: "M", stock: 5 }] }))
    const list = await db.product.findMany({ where: { businessId: a, name: { startsWith: "Polera" } }, orderBy: { stock: "asc" } })
    assert.deepEqual(list.map((p) => [p.name, p.stock]), [["Polera · S", 3], ["Polera · M", 5]])
    ok(await products.updateProduct(list[0].id, { ...base, name: list[0].name, price: 10_000, cost: 4500, stock: 3, applyToVariants: true }))
    const other = await db.product.findUniqueOrThrow({ where: { id: list[1].id } })
    assert.deepEqual([other.price, other.cost, other.stock], [10_000, 4500, 5])
  })

  test("pedido recibido en dos entregas: stock, costo y compra de cada entrega", async () => {
    const orders = await import("@/server/actions/purchase-orders")
    const pan = await get("Pan")
    ok(await orders.savePurchaseOrder({ supplierName: "Molino", items: [{ productId: pan.id, description: "Pan", quantity: 10, unitCost: 210 }, { description: "Bolsas", quantity: 1, unitCost: 1000 }] }))
    const order = await db.purchaseOrder.findFirstOrThrow({ where: { businessId: a }, include: { items: true } })
    const line = (name: string) => order.items.find((i) => i.description === name)!
    const receive = (pans: number, bags: number, payment: "PAID" | "PENDING", dueDate?: string) =>
      orders.receivePurchaseOrder(order.id, { items: [{ id: line("Pan").id, received: pans, unitCost: 220 }, { id: line("Bolsas").id, received: bags, unitCost: 1000 }], updateCosts: true, payment, dueDate })
    assert.equal((await receive(0, 0, "PAID")).ok, false)
    ok(await receive(6, 0, "PAID"))
    assert.equal((await db.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } })).status, "PARTIAL")
    assert.deepEqual([(await get("Pan")).stock, (await get("Pan")).cost], [22, 220])
    ok(await receive(4, 1, "PENDING", today))
    assert.equal((await db.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } })).status, "RECEIVED")
    assert.equal((await get("Pan")).stock, 26)
    assert.equal((await db.expense.findFirstOrThrow({ where: { businessId: a } })).amount, 1320)
    assert.equal((await db.payable.findFirstOrThrow({ where: { businessId: a } })).amount, 1880)
    assert.equal((await receive(1, 0, "PAID")).ok, false)
  })

  test("abonos: no se paga más de lo que se debe, ni dos veces a la vez", async () => {
    const payables = await import("@/server/actions/payables")
    const p = await db.payable.findFirstOrThrow({ where: { businessId: a } })
    assert.equal((await payables.markPayablePaid(p.id, { amount: 1881 })).ok, false)
    ok(await payables.markPayablePaid(p.id, { amount: 880 }))
    const both = await Promise.all([payables.markPayablePaid(p.id), payables.markPayablePaid(p.id)])
    assert.equal(both.filter((r) => r.ok).length, 1)
    const paid = await db.expense.aggregate({ where: { businessId: a, description: { startsWith: p.description }, amount: { not: 1320 } }, _sum: { amount: true } })
    assert.equal(paid._sum.amount, 1880)
    assert.ok((await db.payable.findUniqueOrThrow({ where: { id: p.id } })).paidAt)
  })

  test("transformar y deshacer deja stock y costo como estaban", async () => {
    const products = await import("@/server/actions/products")
    const t = await import("@/server/actions/transformations")
    ok(await products.createProduct({ ...base, name: "Cuarto", cost: 5000, price: 9000, stock: 10, saleUnit: "kg" }))
    ok(await products.createProduct({ ...base, name: "Lomo", cost: 0, price: 12_000, saleUnit: "kg" }))
    const [cuarto, lomo] = [await get("Cuarto"), await get("Lomo")]
    const input = { sourceId: cuarto.id, quantity: 8, outputs: [{ productId: lomo.id, quantity: 5.5 }] }
    const both = await Promise.all([t.createTransformation(input), t.createTransformation(input)])
    assert.equal(both.filter((r) => r.ok).length, 1)
    assert.deepEqual([(await get("Cuarto")).stock, (await get("Lomo")).stock, (await get("Lomo")).cost], [2, 5.5, 7273])
    const saved = await db.transformation.findFirstOrThrow({ where: { businessId: a } })
    assert.equal(saved.waste, 2.5)
    ok(await t.undoTransformation(saved.id))
    assert.deepEqual([(await get("Cuarto")).stock, (await get("Lomo")).stock, (await get("Lomo")).cost], [10, 0, 0])
    assert.equal((await t.undoTransformation(saved.id)).ok, false)
  })

  test("otro negocio o un empleado no pueden", async () => {
    const orders = await import("@/server/actions/purchase-orders")
    const t = await import("@/server/actions/transformations")
    const deposits = await import("@/server/actions/deposits")
    const payables = await import("@/server/actions/payables")
    const order = await db.purchaseOrder.findFirstOrThrow({ where: { businessId: a } })
    const [pan, lomo] = [await get("Pan"), await get("Lomo")]
    const newOrder = { supplierName: "Molino", items: [{ productId: pan.id, description: "Pan", quantity: 1, unitCost: 1 }] }
    ok(await deposits.createDeposit({ channel: "CARD", amount: 1000, date: today }))
    const deposit = await db.paymentDeposit.findFirstOrThrow({ where: { businessId: a } })
    const pending = await db.payable.create({ data: { businessId: a, description: "Luz", amount: 100, dueDate: new Date() } })

    await as(b)
    assert.equal((await orders.savePurchaseOrder(newOrder)).ok, false)
    assert.equal((await orders.savePurchaseOrder({ ...newOrder, items: [{ description: "Bolsas", quantity: 1, unitCost: 1 }] }, order.id)).ok, false)
    assert.equal((await orders.setOrderStatus(order.id, "CANCELLED")).ok, false)
    assert.equal((await t.createTransformation({ sourceId: pan.id, quantity: 1, outputs: [{ productId: lomo.id, quantity: 1 }] })).ok, false)
    assert.equal((await payables.markPayablePaid(pending.id)).ok, false)
    await deposits.deleteDeposit(deposit.id)
    assert.equal(await db.paymentDeposit.count({ where: { id: deposit.id } }), 1)

    await as(a, "EMPLOYEE")
    assert.equal((await orders.savePurchaseOrder(newOrder)).ok, false)
    assert.equal((await deposits.createDeposit({ channel: "CARD", amount: 1, date: today })).ok, false)
    await as(a)
  })
})
