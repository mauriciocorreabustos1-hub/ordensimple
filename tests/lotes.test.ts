// Pruebas de lotes con vencimiento y de recetas dentro de recetas. Las acciones corren de verdad contra la base LOCAL
// (se niegan a correr contra otra) y dejan todo como estaba al terminar.
// Correr con:  npm run test:lotes

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { db } from "@/lib/db"
import { addDays, toDateKey } from "@/lib/dates"
import { expiringQuantity, undatedQuantity } from "@/lib/lots"
import { batchesFromStock, batchShare, flattenItems, recipeTotals, recipeUses, subRecipeUnits, type RecipeLike } from "@/lib/recipes"
import { can, type Permission } from "@/lib/roles"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"
const day = (n: number) => toDateKey(addDays(new Date(), n, TZ), TZ)

describe("cuentas", () => {
  const harina = { unit: "kg", packQty: 1, packPrice: 1000, stock: 10 }
  const queso = { unit: "kg", packQty: 1, packPrice: 8000, stock: 1 }
  const materials = new Map([["harina", harina], ["queso", queso]])
  const masa: RecipeLike = { id: "masa", yieldUnits: 4, batchQty: 2, batchUnit: "kg", items: [{ materialId: "harina", quantity: 1.2, unit: "kg" }] }
  const pizza: RecipeLike = { id: "pizza", yieldUnits: 1, batchQty: null, batchUnit: null, items: [{ subRecipeId: "masa", quantity: 500, unit: "g" }, { materialId: "queso", quantity: 200, unit: "g" }, { materialId: "harina", quantity: 20, unit: "g" }] }
  const recipes = new Map([masa, pizza].map((r) => [r.id, r]))

  test("una receta dentro de otra: costo, medidas y stock", () => {
    assert.equal(batchShare(masa, 500, "g"), 0.25)
    assert.equal(batchShare(masa, 1, "u"), 0.25)
    assert.equal(batchShare(masa, 1, "l"), null)
    assert.equal(batchShare(pizza, 100, "g"), null)
    assert.deepEqual([subRecipeUnits(masa), subRecipeUnits(pizza)], [["g", "kg", "u"], ["u"]])
    const flat = flattenItems(pizza.items, materials, recipes, ["pizza"])
    // 300 g de harina de la masa + 200 g de queso + 20 g de harina.
    assert.equal(Math.round(recipeTotals(flat, 1, 0, 0).totalCost), 300 + 1600 + 20)
    assert.equal(batchesFromStock(flat), 5)
    // La harina se suma aunque venga por dos lados: 0,32 kg por pizza.
    queso.stock = 100
    harina.stock = 0.63
    assert.equal(batchesFromStock(flat), 1)
  })
  test("un círculo no deja la cuenta pegada", () => {
    const loop = new Map<string, RecipeLike>([
      ["a", { ...masa, id: "a", items: [{ subRecipeId: "b", quantity: 1, unit: "u" }] }],
      ["b", { ...masa, id: "b", items: [{ subRecipeId: "a", quantity: 1, unit: "u" }, { materialId: "harina", quantity: 1, unit: "kg" }] }],
    ])
    assert.equal(flattenItems(loop.get("a")!.items, materials, loop, ["a"]).length, 1)
    assert.ok(recipeUses("a", "b", loop) && recipeUses("b", "a", loop) && !recipeUses("masa", "pizza", recipes))
  })
  test("cuánto vence y cuánto no tiene fecha", () => {
    const [soon, late] = [new Date(1000), new Date(9000)]
    assert.equal(expiringQuantity({ stock: 10, expiresAt: soon, lots: [{ remaining: 3, expiresAt: soon }, { remaining: 5, expiresAt: late }] }, new Date(5000)), 3)
    assert.equal(expiringQuantity({ stock: 10, expiresAt: soon, lots: [] }, new Date(5000)), 10)
    assert.equal(undatedQuantity(10.5, [{ remaining: 3.2 }]), 7.3)
    assert.equal(undatedQuantity(2, [{ remaining: 3 }]), 0)
  })
})

describe("acciones contra la base local", () => {
  const tag = randomUUID().slice(0, 8)
  const userId = `prueba-lotes-${tag}`
  let a = ""
  let b = ""
  let ctx: BusinessContext
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError("Sin permiso")
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })

  const as = async (businessId: string, role: "OWNER" | "EMPLOYEE" = "OWNER") => {
    const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, include: { settings: true } })
    ctx = { user: { id: userId, name: "Prueba" }, businessId, business, role, settings: business.settings, timezone: TZ, currency: "CLP" } as unknown as BusinessContext
  }
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const lots = async (productId: string) => (await db.productLot.findMany({ where: { productId }, orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }] })).map((l) => [toDateKey(l.expiresAt, TZ), l.remaining])
  const state = async (id: string) => {
    const p = await db.product.findUniqueOrThrow({ where: { id } })
    return [p.stock, p.expiresAt ? toDateKey(p.expiresAt, TZ) : null]
  }
  const make = (name: string, data: object = {}) => db.product.create({ data: { businessId: a, name, cost: 500, price: 1000, ...data } })

  before(async () => {
    await db.user.create({ data: { id: userId, name: "Prueba", email: `${userId}@ordensimple.test`, emailVerified: true } })
    const base = { onboardingCompleted: true, plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), settings: { create: {} } }
    a = (await db.business.create({ data: { name: "Lotes A", ...base, members: { create: { userId, role: "OWNER" } } } })).id
    b = (await db.business.create({ data: { name: "Lotes B", ...base } })).id
    await as(a)
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  })

  test("entradas con fecha; al vender sale primero lo sin fecha y después lo que vence antes", async () => {
    const { createInventoryMovement } = await import("@/server/actions/inventory")
    const sales = await import("@/server/actions/sales")
    const p = await make("Yogur", { stock: 2 })
    const move = (input: object) => createInventoryMovement({ productId: p.id, type: "IN", quantity: 1, ...input } as Parameters<typeof createInventoryMovement>[0])
    ok(await move({ quantity: 5, expiresAt: day(20) }))
    ok(await move({ quantity: 4, expiresAt: day(3), lotCode: "L-9" }))
    assert.deepEqual(await lots(p.id), [[day(3), 4], [day(20), 5]])
    assert.deepEqual(await state(p.id), [11, day(3)])
    const sell = async (quantity: number) =>
      sales.createSale({ date: day(0), items: [{ productId: p.id, description: "Yogur", quantity, unitPrice: 1000 }], paymentMethod: "CASH" } as unknown as Parameters<typeof sales.createSale>[0])
    ok(await sell(2))
    assert.deepEqual(await lots(p.id), [[day(3), 4], [day(20), 5]])
    ok(await sell(5))
    assert.deepEqual(await lots(p.id), [[day(3), 0], [day(20), 4]])
    assert.deepEqual(await state(p.id), [4, day(20)])
    // Botar de un lote en particular; más de lo que queda, no.
    ok(await move({ quantity: 6, expiresAt: day(40) }))
    const last = await db.productLot.findFirstOrThrow({ where: { productId: p.id, remaining: 6 } })
    ok(await move({ type: "WASTE", quantity: 2, lotId: last.id }))
    assert.deepEqual(await lots(p.id), [[day(3), 0], [day(20), 4], [day(40), 4]])
    assert.equal((await move({ type: "WASTE", quantity: 5, lotId: last.id })).ok, false)
    assert.deepEqual(await state(p.id), [8, day(20)])
    // Un ajuste por conteo hacia abajo también descuenta.
    ok(await move({ type: "ADJUSTMENT", quantity: 1 }))
    assert.deepEqual(await lots(p.id), [[day(3), 0], [day(20), 0], [day(40), 1]])
    ok(await sell(1))
    assert.deepEqual(await state(p.id), [0, null])
    await db.product.delete({ where: { id: p.id } })
    assert.equal(await db.productLot.count({ where: { productId: p.id } }), 0)
  })

  test("producto con una sola fecha: al llegar un lote, lo que había conserva la suya", async () => {
    const { createInventoryMovement } = await import("@/server/actions/inventory")
    const { updateProduct } = await import("@/server/actions/products")
    const p = await make("Queso", { stock: 1.5, saleUnit: "kg", expiresAt: new Date(`${day(5)}T15:00:00Z`) })
    ok(await createInventoryMovement({ productId: p.id, type: "IN", quantity: 0.35, expiresAt: day(30) }))
    assert.deepEqual(await lots(p.id), [[day(5), 1.5], [day(30), 0.35]])
    // Editar el producto no borra ni cambia sus fechas.
    ok(await updateProduct(p.id, { name: "Queso gauda", cost: 500, price: 1200, stock: 1.85, minStock: 0, trackStock: true, active: true, saleUnit: "kg", expiresAt: "" } as Parameters<typeof updateProduct>[1]))
    assert.deepEqual(await state(p.id), [1.85, day(5)])
  })

  test("fechar lo que ya hay, corregir y quitar; dos a la vez no se pasan", async () => {
    const { dateStock, updateLot, deleteLot } = await import("@/server/actions/lots")
    const { getRadar } = await import("@/server/queries/radar")
    const { getInventory } = await import("@/server/queries/inventory")
    const p = await make("Leche", { stock: 10 })
    const both = await Promise.all([dateStock(p.id, { quantity: 6, expiresAt: day(2) }), dateStock(p.id, { quantity: 6, expiresAt: day(2) })])
    assert.equal(both.filter((r) => r.ok).length, 1)
    const inv = await getInventory(a, TZ)
    assert.deepEqual(inv.expiring.filter((x) => x.id === p.id).map((x) => x.stock), [6])
    const { alerts } = await getRadar({ businessId: a, timezone: TZ, currency: "CLP", plan: "PRO", fiadoDays: 15 })
    // 6 leches + 1,5 kg de queso, a $500 de costo: no el stock completo.
    assert.equal(alerts.find((x) => x.id === "por-vencer")?.amount, 6 * 500 + 750)
    const lot = await db.productLot.findFirstOrThrow({ where: { productId: p.id } })
    ok(await updateLot(lot.id, { expiresAt: day(50), code: "X1" }))
    assert.deepEqual(await state(p.id), [10, day(50)])
    for (const [business, role] of [[b, "OWNER"], [a, "EMPLOYEE"]] as const) {
      await as(business, role)
      if (role === "EMPLOYEE" && can("EMPLOYEE", "inventory:manage")) continue
      assert.equal((await updateLot(lot.id, { expiresAt: day(1) })).ok, false)
      assert.equal((await deleteLot(lot.id)).ok, false)
      assert.equal((await dateStock(p.id, { quantity: 1, expiresAt: day(1) })).ok, false)
    }
    await as(a)
    ok(await deleteLot(lot.id))
    assert.deepEqual(await state(p.id), [10, null])
  })

  test("un pedido recibido por partes deja cada entrega con su fecha", async () => {
    const { receivePurchaseOrder } = await import("@/server/actions/purchase-orders")
    const p = await make("Jamón", { stock: 0 })
    const order = await db.purchaseOrder.create({ data: { businessId: a, number: 1, status: "SENT", items: { create: { productId: p.id, description: "Jamón", quantity: 10, unitCost: 500 } } }, include: { items: true } })
    const receive = (received: number, expiresAt?: string) => receivePurchaseOrder(order.id, { items: [{ id: order.items[0].id, received, unitCost: 500, expiresAt, lotCode: "J1" }], updateCosts: true, payment: "NONE" })
    ok(await receive(4, day(9)))
    ok(await receive(6, day(12)))
    assert.deepEqual(await lots(p.id), [[day(9), 4], [day(12), 6]])
  })

  test("recetas: sin círculos, con su costo, y al vender baja el material de adentro", async () => {
    const r = await import("@/server/actions/recipes")
    const sales = await import("@/server/actions/sales")
    const harina = await db.recipeMaterial.create({ data: { businessId: a, name: "Harina", unit: "kg", packQty: 1, packPrice: 1000, stock: 10 } })
    const base = { overheadPct: 0, profitPct: 100 }
    const save = async (id: string | null, input: object) => {
      const x = await r.saveRecipe(id, { ...base, yieldUnits: 1, ...input } as Parameters<typeof r.saveRecipe>[1])
      return x.ok ? x.data!.id : (x.message ?? "")
    }
    const masa = await save(null, { name: "Masa", yieldUnits: 4, batchQty: 2, batchUnit: "kg", overheadPct: 50, items: [{ materialId: harina.id, quantity: 1200, unit: "g" }] })
    const pizza = await save(null, { name: "Pizza", items: [{ subRecipeId: masa, quantity: 500, unit: "g" }] })
    assert.ok(await db.recipe.findUnique({ where: { id: pizza } }))
    assert.match(await save(masa, { name: "Masa", batchQty: 2, batchUnit: "kg", items: [{ subRecipeId: pizza, quantity: 1, unit: "u" }] }), /ya lleva esta/)
    assert.match(await save(masa, { name: "Masa", items: [{ materialId: harina.id, quantity: 1, unit: "kg" }] }), /deja anotado cuánto pesa/)
    assert.match(await save(null, { name: "Mala", items: [{ subRecipeId: pizza, quantity: 100, unit: "g" }] }), /anota en ella cuánto pesa/)
    assert.equal((await r.saveRecipe(null, { ...base, name: "Doble", yieldUnits: 1, items: [{ subRecipeId: masa, materialId: harina.id, quantity: 1, unit: "u" }] })).ok, false)
    assert.equal((await r.deleteRecipe(masa)).ok, false)
    ok(await r.applyRecipeToProduct(pizza, { newName: "Pizza familiar" }))
    const product = await db.product.findFirstOrThrow({ where: { businessId: a, name: "Pizza familiar" } })
    // 300 g de harina: el % adicional de la masa no se suma dos veces.
    assert.deepEqual([product.cost, product.price], [300, 600])
    const sale = await sales.createSale({ date: day(0), items: [{ productId: product.id, description: "Pizza", quantity: 2, unitPrice: 600 }], paymentMethod: "CASH" } as unknown as Parameters<typeof sales.createSale>[0])
    ok(sale)
    const stock = async () => Math.round((await db.recipeMaterial.findUniqueOrThrow({ where: { id: harina.id } })).stock! * 1000) / 1000
    assert.equal(await stock(), 9.4)
    const row = await db.sale.findFirstOrThrow({ where: { businessId: a }, orderBy: { createdAt: "desc" } })
    ok(await sales.deleteSale(row.id))
    assert.equal(await stock(), 10)
    await as(b)
    assert.match(await save(null, { name: "Ajena", items: [{ subRecipeId: masa, quantity: 1, unit: "u" }] }), /ya no existe/)
    await as(a)
    ok(await r.deleteRecipe(pizza))
    ok(await r.deleteRecipe(masa))
  })
})
