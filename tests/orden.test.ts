// Pruebas de gastos fijos, presupuestos, edición de varios productos y buscador. Las acciones corren de verdad contra
// la base LOCAL (se niegan a correr contra otra) y dejan todo como estaba al terminar.
// Correr con:  npm run test:orden

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { byPercent, priceFromMargin, roundPrice } from "@/lib/bulk-edit"
import { db } from "@/lib/db"
import { startOfMonth, toDateKey, toMonthKey, zonedTimeToUtc } from "@/lib/dates"
import { dueBefore, dueKey, firstLastMonth, nextDue, shiftMonth } from "@/lib/fixed-expenses"
import { budgetAlert, fixedPendingAlert } from "@/lib/radar"
import { can, type Permission } from "@/lib/roles"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"

describe("cuentas", () => {
  test("meses: cambio de año y meses cortos", () => {
    assert.equal(shiftMonth("2026-12", 1), "2027-01")
    assert.equal(shiftMonth("2027-01", -1), "2026-12")
    assert.equal(dueKey("2027-02", 31), "2027-02-28")
    assert.equal(dueKey("2028-02", 30), "2028-02-29")
    assert.equal(nextDue({ day: 31, lastMonth: "2026-10" }, TZ).key, "2026-11-30")
    const now = zonedTimeToUtc(2027, 1, 15, TZ, 9)
    assert.equal(firstLastMonth(true, now, TZ), "2026-12")
    assert.equal(firstLastMonth(false, now, TZ), "2027-01")
  })
  test("lo que toca antes de una fecha, con los atrasados", () => {
    const rows = [{ id: "a", day: 5, lastMonth: "2026-10" }, { id: "b", day: 1, lastMonth: "2026-12" }]
    const due = dueBefore(rows, zonedTimeToUtc(2027, 1, 3, TZ), TZ)
    assert.deepEqual(due.map((d) => `${d.id} ${d.month}`), ["a 2026-11", "a 2026-12", "b 2027-01"])
  })
  test("precios en grupo", () => {
    assert.equal(byPercent(10_000, 7.5), 10_750)
    assert.equal(byPercent(10_000, -10), 9000)
    assert.deepEqual((["none", "10", "50", "100", "90", "990"] as const).map((m) => roundPrice(10_743, m)), [10_743, 10_740, 10_750, 10_700, 10_790, 10_990])
    assert.deepEqual((["10", "100", "90", "990"] as const).map((m) => roundPrice(2, m)), [10, 100, 90, 990])
    assert.equal(roundPrice(1990, "990"), 1990)
    assert.equal(priceFromMargin(700, 30), 1000)
    assert.equal(priceFromMargin(0, 30), null)
  })
  test("avisos: presupuesto pasado, justo o en orden", () => {
    assert.equal(budgetAlert([{ name: "Luz", spent: 90, budget: 100 }], 2, "CLP"), null)
    assert.equal(budgetAlert([{ name: "Luz", spent: 95, budget: 100 }], 12, "CLP")?.id, "presupuesto-justo")
    assert.equal(budgetAlert([{ name: "Arriendo", spent: 100, budget: 100 }], 12, "CLP"), null)
    const over = budgetAlert([{ name: "Luz", spent: 150, budget: 100 }, { name: "Agua", spent: 10, budget: 100 }], 12, "CLP")
    assert.deepEqual([over?.id, over?.amount], ["presupuesto-pasado", 50])
    assert.equal(fixedPendingAlert([], "CLP"), null)
  })
})

describe("acciones contra la base local", () => {
  const tag = randomUUID().slice(0, 8)
  const userId = `prueba-orden-${tag}`
  let a = ""
  let b = ""
  let rent = ""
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
  const now = new Date()
  const today = toDateKey(now, TZ)
  const month = toMonthKey(now, TZ)
  const expenses = (description: string) => db.expense.findMany({ where: { businessId: a, description }, orderBy: { date: "asc" } })

  before(async () => {
    await db.user.create({ data: { id: userId, name: "Prueba", email: `${userId}@ordensimple.test`, emailVerified: true } })
    const base = { onboardingCompleted: true, settings: { create: {} } }
    a = (await db.business.create({ data: { name: "Orden A", plan: "PRO", planExpiresAt: new Date(Date.now() + 86_400_000), ...base, members: { create: { userId, role: "OWNER" } } } })).id
    b = (await db.business.create({ data: { name: "Orden B", ...base } })).id
    rent = (await db.expenseCategory.create({ data: { businessId: a, name: "Arriendo" } })).id
    await as(a)
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  })

  test("gasto fijo automático: se anota una sola vez, aunque la tarea corra dos veces a la vez", async () => {
    const { saveFixedExpense } = await import("@/server/actions/fixed-expenses")
    const { recordDueFixed } = await import("@/server/fixed-expenses")
    // Día 1: siempre ya pasó o es hoy.
    ok(await saveFixedExpense(null, { description: "Arriendo local", amount: 300_000, day: 1, automatic: true, categoryId: rent, includeThisMonth: true }))
    let rows = await expenses("Arriendo local")
    assert.equal(rows.length, 1)
    assert.deepEqual([rows[0].automatic, rows[0].categoryId, toMonthKey(rows[0].date, TZ)], [true, rent, month])
    await recordDueFixed(now, a)
    assert.equal((await expenses("Arriendo local")).length, 1)
    // Dos meses después, con la tarea sin correr y dos copias a la vez: uno por mes, en su día.
    const later = new Date(startOfMonth(now, TZ, 2).getTime() + 9 * 86_400_000)
    await Promise.all([recordDueFixed(later, a), recordDueFixed(later, a)])
    rows = await expenses("Arriendo local")
    assert.deepEqual(rows.map((r) => toDateKey(r.date, TZ)), [`${month}-01`, `${shiftMonth(month, 1)}-01`, `${shiftMonth(month, 2)}-01`].map((k, i) => (i === 0 && today === k ? today : k)))
    // Borrar uno no hace que vuelva a aparecer.
    await db.expense.delete({ where: { id: rows[2].id } })
    await recordDueFixed(later, a)
    assert.equal((await expenses("Arriendo local")).length, 2)
    // Si parte el próximo mes, hoy no se anota nada.
    ok(await saveFixedExpense(null, { description: "Internet", amount: 25_000, day: 1, automatic: true }))
    assert.equal((await expenses("Internet")).length, 0)
  })

  test("gasto fijo con monto variable: se confirma una vez, o se salta", async () => {
    const fixedActions = await import("@/server/actions/fixed-expenses")
    const { createExpense } = await import("@/server/actions/expenses")
    const { getCashOutlook } = await import("@/server/queries/cashflow")
    ok(await fixedActions.saveFixedExpense(null, { description: "Luz", amount: 40_000, day: 1, automatic: false, includeThisMonth: true }))
    const luz = await db.fixedExpense.findFirstOrThrow({ where: { businessId: a, description: "Luz" } })
    assert.equal((await expenses("Luz")).length, 0)
    assert.ok((await getCashOutlook({ businessId: a, timezone: TZ, business: { country: "CL" }, settings: { chargesVat: false, vatDueDay: 20, ppmRate: 0 } })).payables.some((p) => p.description === "Luz"))
    const input = { description: "Luz", amount: 43_210, date: today, fixed: { id: luz.id, month } }
    const both = await Promise.all([createExpense(input), createExpense(input)])
    assert.equal(both.filter((r) => r.ok).length, 1)
    const rows = await expenses("Luz")
    assert.deepEqual(rows.map((r) => [r.amount, r.automatic]), [[43_210, false]])
    ok(await fixedActions.skipFixedExpense(luz.id))
    assert.equal((await db.fixedExpense.findUniqueOrThrow({ where: { id: luz.id } })).lastMonth, shiftMonth(month, 1))
    // Honorarios: nunca solos, porque llevan retención.
    const fees = await db.expenseCategory.create({ data: { businessId: a, name: "Honorarios" } })
    assert.equal((await fixedActions.saveFixedExpense(null, { description: "Contador", amount: 50_000, day: 1, automatic: true, categoryId: fees.id })).ok, false)
  })

  test("presupuesto: avisa al pasarse, en el gasto y en OrdenRadar", async () => {
    const { saveBudgets } = await import("@/server/actions/fixed-expenses")
    const { createExpense } = await import("@/server/actions/expenses")
    const { getRadar } = await import("@/server/queries/radar")
    ok(await saveBudgets([{ categoryId: rent, amount: 350_000 }]))
    const small = await createExpense({ description: "Estacionamiento", amount: 10_000, date: today, categoryId: rent })
    assert.ok(small.ok && !small.data?.notice)
    const big = await createExpense({ description: "Bodega", amount: 100_000, date: today, categoryId: rent })
    assert.match((big.ok && big.data?.notice) || "", /pasó su presupuesto/)
    const { alerts } = await getRadar({ businessId: a, timezone: TZ, currency: "CLP", plan: "FREE", fiadoDays: 15 })
    assert.ok(alerts.some((x) => x.id === "presupuesto-pasado"))
    ok(await saveBudgets([{ categoryId: rent, amount: 0 }]))
    assert.equal((await db.expenseCategory.findUniqueOrThrow({ where: { id: rent } })).monthlyBudget, null)
  })

  test("varios productos: todo o nada, con historial, combos al día y sin pisar cambios de otros", async () => {
    const { bulkUpdateProducts } = await import("@/server/actions/bulk-products")
    const make = (name: string, data: object = {}) => db.product.create({ data: { businessId: a, name, cost: 500, price: 1000, ...data } })
    const [pan, cafe, combo] = [await make("Pan amasado"), await make("Café", { wholesalePrice: 900 }), await make("Desayuno", { cost: 1000, price: 2500, trackStock: false })]
    await db.comboItem.createMany({ data: [pan, cafe].map((p) => ({ businessId: a, comboId: combo.id, productId: p.id, quantity: 1 })) })
    const get = (id: string) => db.product.findUniqueOrThrow({ where: { id }, include: { category: true } })
    const was = { cost: 500, price: 1000 }
    // Uno malo detiene todos.
    assert.equal((await bulkUpdateProducts([{ id: pan.id, was, price: 1200 }, { id: cafe.id, was, price: 850 }])).ok, false)
    assert.equal((await get(pan.id)).price, 1000)
    assert.equal((await bulkUpdateProducts([{ id: pan.id, was: { cost: 500, price: 999 }, price: 1200 }])).ok, false)
    assert.equal((await bulkUpdateProducts([{ id: pan.id, was, minStock: 1.5 }])).ok, false)
    ok(
      await bulkUpdateProducts([
        { id: pan.id, was, cost: 600, price: 1200, categoryName: "Desayunos", minStock: 4 },
        { id: cafe.id, was, active: false, categoryName: "Desayunos" },
        { id: combo.id, was: { cost: 1000, price: 2500 }, cost: 1, price: 2600 },
      ]),
    )
    const [p, c, k] = [await get(pan.id), await get(cafe.id), await get(combo.id)]
    assert.deepEqual([p.cost, p.price, p.minStock, p.category?.name], [600, 1200, 4, "Desayunos"])
    assert.deepEqual([c.price, c.active, c.categoryId, c.wholesalePrice], [1000, false, p.categoryId, 900])
    // El costo del combo es la suma de lo que trae, no el que se mande.
    assert.deepEqual([k.cost, k.price], [1100, 2600])
    assert.equal(await db.priceChange.count({ where: { productId: pan.id, source: "Edición de varios" } }), 1)
    assert.equal(await db.priceChange.count({ where: { productId: cafe.id } }), 0)
    assert.ok(Math.abs(p.updatedAt.getTime() - Date.now()) < 60_000)
    await as(b)
    assert.equal((await bulkUpdateProducts([{ id: pan.id, was: { cost: 600, price: 1200 }, price: 1 }])).ok, false)
    await as(a, "EMPLOYEE")
    assert.equal((await bulkUpdateProducts([{ id: pan.id, was: { cost: 600, price: 1200 }, price: 1 }])).ok, false)
    await as(a)
    assert.equal((await get(pan.id)).price, 1200)
  })

  test("buscador: sin tildes, por código, y solo lo que cada quien puede ver", async () => {
    const { searchBusiness } = await import("@/server/actions/search")
    await db.customer.create({ data: { businessId: a, name: "José Muñoz", phone: "+56911112222" } })
    await db.supplier.create({ data: { businessId: a, name: "Molino Ñuble" } })
    const pan = await db.product.findFirstOrThrow({ where: { businessId: a, name: "Pan amasado" } })
    await db.productBarcode.create({ data: { businessId: a, productId: pan.id, code: "7809999000011" } })
    const groups = async (t: string) => (await searchBusiness(t)).map((h) => `${h.group}: ${h.title}`)
    assert.deepEqual(await groups("munoz jose"), ["Clientes: José Muñoz"])
    assert.deepEqual(await groups("11112222"), ["Clientes: José Muñoz"])
    assert.deepEqual(await groups("AMASADO pan"), ["Productos: Pan amasado"])
    assert.deepEqual(await groups("7809999000011"), ["Productos: Pan amasado"])
    assert.deepEqual(await groups("nuble"), ["Proveedores: Molino Ñuble"])
    assert.deepEqual(await groups("bodega"), ["Gastos: Bodega"])
    // Los comodines se buscan como texto, y con una letra no se busca.
    assert.deepEqual([await groups("%%"), await groups("__"), await groups("p"), await groups("' OR 1=1")], [[], [], [], []])
    await as(a, "EMPLOYEE")
    assert.deepEqual(await groups("nuble"), [])
    assert.equal((await searchBusiness("amasado"))[0].href, "/dashboard/inventario")
    assert.deepEqual(await groups("cafe"), [], "un producto inactivo no le sale al empleado")
    await as(b)
    assert.deepEqual([await groups("munoz"), await groups("amasado"), await groups("bodega")], [[], [], []])
  })

  test("otro negocio o un empleado no pueden tocar los gastos fijos ni el presupuesto", async () => {
    const f = await import("@/server/actions/fixed-expenses")
    const { createExpense } = await import("@/server/actions/expenses")
    const row = await db.fixedExpense.findFirstOrThrow({ where: { businessId: a, description: "Internet" } })
    const input = { description: "X1", amount: 1, day: 1, automatic: true }
    for (const role of ["OWNER", "EMPLOYEE"] as const) {
      await as(role === "OWNER" ? b : a, role)
      assert.equal((await f.saveFixedExpense(row.id, input)).ok, false)
      assert.equal((await f.deleteFixedExpense(row.id)).ok, false)
      assert.equal((await f.skipFixedExpense(row.id)).ok, false)
      assert.equal((await createExpense({ description: "Internet", amount: 1, date: today, fixed: { id: row.id, month: shiftMonth(month, 1) } })).ok, false)
      await f.saveBudgets([{ categoryId: rent, amount: 1 }])
    }
    assert.deepEqual(await db.fixedExpense.findUnique({ where: { id: row.id } }), row)
    assert.equal((await db.expenseCategory.findUniqueOrThrow({ where: { id: rent } })).monthlyBudget, null)
    assert.equal(await db.expense.count({ where: { businessId: b } }), 0)
  })
})
