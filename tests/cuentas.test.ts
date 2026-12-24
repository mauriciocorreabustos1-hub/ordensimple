// Pruebas de que las cuentas calcen entre Inicio, Reportes, Resultados, Flujo de caja, Caja y Balance; y del historial,
// los avisos y los permisos. Las acciones corren de verdad contra la base LOCAL y limpian al terminar.
// Correr con:  npm run test:cuentas

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { changesText, preferencesSummary } from "@/lib/activity-areas"
import { db } from "@/lib/db"
import { addDays, startOfDay, startOfMonth, toDateKey, zonedParts } from "@/lib/dates"
import { can, type Permission } from "@/lib/roles"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"
const VAT = 0.19

test("el historial solo cuenta lo que cambió", () => {
  assert.equal(changesText([["precio", "1", "1"], ["stock", "2", "3"]]), "stock de 2 a 3")
  assert.equal(preferencesSummary({ chargesVat: true, weeklySummary: true }, { chargesVat: true, weeklySummary: false }), null)
  assert.equal(preferencesSummary({ chargesVat: true, cardFeeDebit: 0 }, { chargesVat: false, cardFeeDebit: 1.79 }), "Cambió la configuración: cobrar IVA de sí a no, comisión de débito de 0 % a 1,79 %")
})

describe("cuentas de un negocio", () => {
  const tag = randomUUID().slice(0, 8)
  const userId = `prueba-cuentas-${tag}`
  let id = ""
  let other = ""
  let ctx: BusinessContext
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError()
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })

  const as = async (role: "OWNER" | "EMPLOYEE" = "OWNER") => {
    const business = await db.business.findUniqueOrThrow({ where: { id }, include: { settings: true } })
    ctx = { user: { id: userId, name: "Prueba" }, businessId: id, business, role, settings: business.settings, timezone: TZ, currency: "CLP" } as unknown as BusinessContext
  }
  const now = new Date()
  const today = toDateKey(now, TZ)
  const from = startOfMonth(now, TZ)
  const to = startOfMonth(now, TZ, 1)
  const p = zonedParts(now, TZ)
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const log = async () => (await db.activityLog.findMany({ where: { businessId: id }, orderBy: { createdAt: "desc" } })).map((r) => r.summary.replace(/\s/g, " "))
  const queries = async () => ({
    ...(await import("@/server/queries/money")),
    ...(await import("@/server/queries/results")),
    ...(await import("@/server/queries/reports")),
    ...(await import("@/server/queries/cashflow")),
    ...(await import("@/server/queries/cash")),
    ...(await import("@/server/queries/balance")),
  })

  before(async () => {
    await db.user.create({ data: { id: userId, name: "Prueba", email: `${userId}@ordensimple.test`, emailVerified: true } })
    const plan = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), onboardingCompleted: true }
    id = (
      await db.business.create({
        data: { name: "Cuentas", ...plan, members: { create: { userId, role: "OWNER" } }, settings: { create: { chargesVat: true, cardFeeDebit: 1.79, cardFeeCredit: 2.95, openingCash: 1_000_000, openingCashAt: new Date(Date.now() - 1000) } } },
      })
    ).id
    other = (await db.business.create({ data: { name: "Otro", ...plan } })).id
    await as()
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [id, other] } } })
    await db.user.delete({ where: { id: userId } })
    await db.$disconnect()
  })

  test("ventas, gastos, comisión, IVA, utilidad y caja calzan en todas las secciones", async () => {
    const arriendo = await db.expenseCategory.create({ data: { businessId: id, name: "Arriendo" } })
    const sale = (total: number, paymentMethod: "CASH" | "DEBIT" | "CREDIT", extra: object = {}) =>
      db.sale.create({ data: { businessId: id, total, paymentMethod, createdById: userId, items: { create: { description: "Pan", quantity: 1, unitPrice: total, unitCost: Math.round(total / 2), subtotal: total } }, ...extra } })
    const debit = await sale(33_333, "DEBIT")
    await sale(77_777, "CREDIT")
    const cash = await sale(50_000, "CASH")
    await db.salePayment.create({ data: { saleId: cash.id, method: "DEBIT", amount: 11_111 } })
    // Una devolución: resta plata y comisión, pero no es una venta más.
    await sale(-3_333, "DEBIT", { returnOfId: debit.id })
    await db.expense.create({ data: { businessId: id, description: "Arriendo", amount: 20_000, hasInvoice: true, categoryId: arriendo.id, createdById: userId } })

    const q = await queries()
    const fee = Math.round(((33_333 - 3_333 + 11_111) * 1.79 + 77_777 * 2.95) / 100)
    const [money, income, year, report, flow, onHand] = await Promise.all([
      q.getMoneySummary(id, from, to, VAT, true),
      q.getIncomeStatement(id, from, to, VAT),
      q.getYearSummary(id, p.year, p.month, TZ, VAT),
      q.getReport(id, from, to, TZ),
      q.getCashFlow(id, from, to, TZ),
      q.getCashOnHand(id, ctx.settings),
    ])
    const month = year.rows[p.month - 1]
    const sales = 33_333 + 77_777 + 50_000 - 3_333
    for (const n of [money.sales, income.statement.sales, month.s.sales, report.current.sales]) assert.equal(n, sales)
    for (const n of [money.salesCount, income.salesCount, report.current.salesCount]) assert.equal(n, 3)
    // La comisión pesa en todas partes, y las dos vistas de Resultados dan la misma utilidad e IVA.
    assert.equal(report.current.cardFees, fee)
    assert.equal(report.categories.find((c) => c.id === "card-fees")?.total, fee)
    assert.equal(income.categories.find((c) => c.name === "Comisión máquina de tarjetas")?.total, fee)
    assert.equal(income.statement.operatingExpenses, 20_000 - Math.round(20_000 - 20_000 / 1.19) + fee)
    assert.equal(income.statement.profit, month.s.profit)
    assert.equal(money.profit, month.s.profit)
    assert.deepEqual(income.statement.vat, month.s.vat)
    // La plata: lo mismo en Inicio, en Flujo de caja y en el saldo de caja y banco.
    assert.equal(flow.net, sales - 20_000 - fee)
    assert.equal(money.cashFlow, flow.net)
    assert.equal(onHand, 1_000_000 + flow.net)
    assert.equal(flow.byCategory.reduce((s, c) => s + c.total, 0) + flow.withdrawals + flow.loans, flow.outflow)
    assert.equal(flow.days.at(-1)?.balance, flow.net)
  })

  test("cuota de préstamo: baja la deuda y la plata, no la utilidad ni los retiros; se puede deshacer", async () => {
    const balance = await import("@/server/actions/balance")
    const q = await queries()
    const dueDay = Math.min(28, p.day + 1)
    ok(await balance.saveLoan({ lender: "Banco", balance: 300_000, installment: 100_000, dueDay }))
    const loan = await db.loan.findFirstOrThrow({ where: { businessId: id } })
    const look = async () => {
      const [cash, money, flow, day, b] = await Promise.all([q.getCashOnHand(id, ctx.settings), q.getMoneySummary(id, from, to, VAT, true), q.getCashFlow(id, from, to, TZ), q.getCashDay(id, TZ, today), q.getBalance(ctx, now)])
      return { cash: cash!, profit: money.profit, flow: flow.net, home: money.cashFlow, loans: flow.loans, till: day.withdrawalsCash, taken: b.withdrawals.total, listed: b.withdrawals.list.length, net: b.net }
    }
    const before = await look()
    // Una cuota a la vez: la segunda de un doble toque no pasa.
    const twice = await Promise.all([1, 2].map(() => balance.payLoanInstallment(loan.id, { amount: 100_000, source: "CASH" })))
    const paid = twice.filter((r) => r.ok).length
    assert.ok(paid >= 1)
    assert.equal((await db.loan.findUniqueOrThrow({ where: { id: loan.id } })).balance, 300_000 - paid * 100_000)
    const done = await look()
    const out = paid * 100_000
    assert.deepEqual(done, { ...before, cash: before.cash - out, flow: before.flow - out, home: before.home - out, loans: out, till: out })
    assert.equal((await balance.payLoanInstallment(loan.id, { amount: 999_999, source: "BANK" })).ok, false)
    // Pagada antes de su fecha, no vuelve a aparecer este mes entre los pagos que vienen.
    if (p.day < 27) {
      const next = (await q.getCashOutlook(ctx, now, 60)).payables.filter((x) => x.kind === "loan")
      assert.ok(next.every((x) => x.dueDate >= to))
    }
    // Ya anotada como gasto: solo baja la deuda.
    ok(await balance.payLoanInstallment(loan.id, { amount: 50_000, source: "NONE" }))
    assert.equal((await log())[0], "Anotó el pago de $50.000 del préstamo de Banco (solo bajó la deuda, sin sacar dinero)")
    const { balance: owed } = await db.loan.findUniqueOrThrow({ where: { id: loan.id } })
    ok(await balance.saveLoan({ lender: "Banco", balance: owed + 1000, installment: 100_000, dueDay }, loan.id))
    assert.match((await log())[0], /^Editó el préstamo de Banco: deuda de /)
    ok(await balance.saveLoan({ lender: "Banco", balance: owed, installment: 100_000, dueDay }, loan.id))
    assert.equal((await look()).cash, done.cash)
    for (const w of await db.ownerWithdrawal.findMany({ where: { businessId: id, kind: "LOAN" } })) ok(await balance.deleteWithdrawal(w.id))
    assert.equal((await db.loan.findUniqueOrThrow({ where: { id: loan.id } })).balance, 250_000)
    assert.equal((await look()).cash, before.cash)
    ok(await balance.deleteLoan(loan.id))
    assert.equal((await log())[0], "Borró el préstamo de Banco (debía $250.000)")
  })

  test("el impuesto del mes pasado sigue siendo deuda hasta que vence", async () => {
    const q = await queries()
    // Un día fijo antes del vencimiento (el 20), para que no dependa de cuándo se corre.
    const at = new Date(Date.UTC(p.year, p.month, 5, 15))
    const b = await q.getBalance(ctx, at)
    const tax = b.liabilities.find((l) => l.key === "last-taxes")
    assert.ok(tax && tax.value > 0)
    assert.equal(b.net, b.totalAssets - b.liabilities.reduce((s, l) => s + l.value, 0))
    await db.balanceSnapshot.deleteMany({ where: { businessId: id } })
  })

  test("editar y borrar queda en el historial con quién y qué", async () => {
    const [sales, expenses] = [await import("@/server/actions/sales"), await import("@/server/actions/expenses")]
    const r = await sales.createQuickSale({ amount: 5000, date: today, paymentMethod: "CASH" })
    ok(r)
    const saleId = (r.ok && r.data?.saleId) || ""
    ok(await sales.updateQuickSale(saleId, { amount: 4000, date: today, paymentMethod: "TRANSFER" }))
    assert.match((await log())[0], /^Editó la venta de \$5\.000 .*total de \$5\.000 a \$4\.000, pago de efectivo a transferencia$/)
    await as("EMPLOYEE")
    const count = (await log()).length
    assert.equal((await sales.deleteSale(saleId)).ok, false)
    assert.equal((await log()).length, count, "lo que no se hizo no se anota")
    await as()
    ok(await sales.deleteSale(saleId))
    assert.match((await log())[0], /^Eliminó una venta de \$4\.000 \(transferencia\)/)
    ok(await expenses.createExpense({ description: "Luz", amount: 9000, date: today }))
    const luz = await db.expense.findFirstOrThrow({ where: { businessId: id, description: "Luz" } })
    ok(await expenses.updateExpense(luz.id, { description: "Luz", amount: 9500, date: today }))
    assert.equal((await log())[0], "Editó el gasto “Luz”: monto de $9.000 a $9.500")
    ok(await expenses.deleteExpense(luz.id))
    const { listActivity } = await import("@/server/activity")
    assert.ok((await listActivity(id, "gastos", 1)).rows.every((x) => x.area === "gastos" && x.userName === "Prueba"))
    assert.equal((await listActivity(other, null, 1)).rows.length, 0)
  })

  test("un empleado no puede borrar a un cliente con fiado, abonos o tarjeta de fidelidad, aunque esté al día", async () => {
    const [sales, contacts] = [await import("@/server/actions/sales"), await import("@/server/actions/contacts")]
    ok(await sales.createQuickSale({ amount: 7000, date: today, paymentMethod: "FIADO", customerName: "Rosa" }))
    const rosa = await db.customer.findFirstOrThrow({ where: { businessId: id, name: "Rosa" } })
    const free = await db.customer.create({ data: { businessId: id, name: "Sin deuda" } })
    await as("EMPLOYEE")
    assert.equal((await contacts.deleteCustomer(rosa.id)).ok, false)
    await db.customerPayment.create({ data: { businessId: id, customerId: rosa.id, amount: 7000 } })
    assert.equal((await contacts.deleteCustomer(rosa.id)).ok, false, "al día, pero sus abonos son plata que entró")
    assert.equal(await db.customerPayment.count({ where: { customerId: rosa.id } }), 1)
    await db.customerPayment.updateMany({ where: { customerId: rosa.id }, data: { amount: 2000 } })
    ok(await contacts.deleteCustomer(free.id))
    const loyal = await db.customer.create({ data: { businessId: id, name: "Luis", loyaltyCard: { create: { businessId: id, token: `t-${tag}`, balance: 9 } } } })
    assert.equal((await contacts.deleteCustomer(loyal.id)).ok, false)
    assert.equal(await db.loyaltyCard.count({ where: { customerId: loyal.id } }), 1)
    await as()
    ok(await contacts.deleteCustomer(rosa.id))
    assert.equal((await log())[0], "Eliminó al cliente Rosa, que debía $5.000 y tenía $2.000 en abonos")
    ok(await contacts.deleteCustomer(loyal.id))
    assert.equal((await log())[0], "Eliminó al cliente Luis, que tenía una tarjeta de fidelidad con saldo 9")
  })

  test("el precio por mayor y los precios aplicados a las variantes quedan en el historial", async () => {
    const { updateProduct } = await import("@/server/actions/products")
    const variantGroup = `g-${tag}`
    const make = (name: string, price: number) => db.product.create({ data: { businessId: id, name, cost: 500, price, variantGroup } })
    const [a] = [await make("Polera S", 1000), await make("Polera M", 900), await make("Polera L", 1000)]
    const input = { name: "Polera S", cost: 500, price: 1000, stock: 0, minStock: 0, saleUnit: "u", trackStock: false, active: true } as unknown as Parameters<typeof updateProduct>[1]
    ok(await updateProduct(a.id, { ...input, applyToVariants: true }))
    assert.equal((await log())[0], "Editó Polera S: aplicó su precio ($1.000) y costo ($500) a 1 variante")
    ok(await updateProduct(a.id, { ...input, wholesalePrice: 800, wholesaleMin: 6 }))
    assert.equal((await log())[0], "Editó Polera S: precio por mayor de ninguno a $800, mínimo por mayor de ninguno a 6")
  })

  test("los avisos son de cada persona y negocio, se ven una vez como nuevos y no salen como anuncio", async () => {
    const { notifyPeople } = await import("@/server/push")
    const { openAlerts, unseenAlerts } = await import("@/server/queries/my-alerts")
    const { unreadNotices } = await import("@/server/support")
    await notifyPeople(id, [userId, userId], { title: "📦 Stock bajo", body: "Pan", url: "/dashboard/inventario" })
    assert.equal(await unseenAlerts(userId, id), 1)
    assert.equal(await unseenAlerts(userId, other), 0)
    assert.equal((await unreadNotices(userId, id)).length, 0)
    const [first] = await openAlerts(userId, id)
    assert.deepEqual([first.title, first.readAt], ["Stock bajo", null])
    assert.ok((await openAlerts(userId, id))[0].readAt)
  })

  test("la limpieza borra solo lo antiguo", async () => {
    const { cleanOldActivity } = await import("@/server/activity")
    const old = addDays(startOfDay(now, TZ), -400, TZ)
    await db.activityLog.create({ data: { businessId: id, userName: "Prueba", area: "ventas", summary: "vieja", createdAt: old } })
    await db.notification.createMany({ data: [{ businessId: id, userId, type: "ALERT", title: "viejo", createdAt: old }, { businessId: id, userId, type: "SYSTEM", title: "anuncio", createdAt: old }] })
    const before = (await log()).length
    await cleanOldActivity(now)
    assert.equal((await log()).length, before - 1)
    assert.deepEqual((await db.notification.findMany({ where: { businessId: id }, orderBy: { createdAt: "asc" } })).map((n) => n.title), ["anuncio", "Stock bajo"])
  })
})
