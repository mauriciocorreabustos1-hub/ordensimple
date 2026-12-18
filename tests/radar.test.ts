// Pruebas del pronóstico, OrdenRadar, las métricas del panel y que cada negocio vea solo lo suyo.
// Usan la base LOCAL (se niegan a correr contra otra) y dejan todo como estaba al terminar.
// Correr con:  npm run test:radar

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, test } from "node:test"
import { db } from "@/lib/db"
import { addDays, startOfDay } from "@/lib/dates"
import { forecastMonth, type DaySales } from "@/lib/forecast"
import { PLANS_ENFORCED } from "@/lib/plans"
import { debtAlert, lossAlert, marginAlerts, salesDropAlert, sortAlerts, stockAlerts } from "@/lib/radar"
import { saasMetrics, type SubRow } from "@/lib/saas-metrics"
import { segmentPeople } from "@/server/announcements"
import { recordPayment } from "@/server/billing"
import { getRadar } from "@/server/queries/radar"
import { myTickets, unreadNotices } from "@/server/support"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"
const text = (s: string) => s.replace(/\s/g, " ")

describe("pronóstico", () => {
  const weeks = (n: number, sales: (weekday: number) => number): DaySales[] => Array.from({ length: n * 7 }, (_, i) => ({ weekday: (i + 1) % 7, sales: sales((i + 1) % 7) }))
  test("sin historial suficiente no da una cifra", () => {
    assert.equal(forecastMonth(weeks(2, () => 1000), 5000, { weekday: 1, sales: 0 }, 10), null)
    assert.equal(forecastMonth(weeks(4, (d) => (d === 6 ? 1000 : 0)), 5000, { weekday: 1, sales: 0 }, 10), null)
  })
  test("respeta que unos días se vende más que otros", () => {
    // Sábado 7.000, resto 1.000: lo que queda es hoy (lunes) más martes a domingo.
    const f = forecastMonth(weeks(4, (d) => (d === 6 ? 7000 : 1000)), 20_000, { weekday: 1, sales: 0 }, 6)!
    assert.equal(f.total, 20_000 + 1000 + 5 * 1000 + 7000)
    assert.equal(f.next7, 13_000)
    assert.equal(f.low, f.total)
  })
  test("lo que ya se vendió hoy no se cuenta dos veces, y el mínimo nunca baja de lo vendido", () => {
    const f = forecastMonth(weeks(4, () => 1000), 5000, { weekday: 1, sales: 3000 }, 0)!
    assert.equal(f.total, 5000)
    assert.ok(f.low >= 5000)
  })
})

describe("alertas", () => {
  test("ventas que bajan: solo con historia y caída real", () => {
    assert.equal(salesDropAlert(70, 400, 5, "CLP"), null)
    assert.equal(salesDropAlert(90, 400, 50, "CLP"), null)
    assert.equal(salesDropAlert(0, 400, 50, "CLP"), null)
    assert.equal(salesDropAlert(70, 400, 50, "CLP")?.level, "atento")
    assert.equal(salesDropAlert(50, 400, 50, "CLP")?.level, "urgente")
  })
  test("stock: avisa de lo que se vende, no de lo que está parado", () => {
    const item = { minStock: 0, price: 1000 }
    assert.equal(stockAlerts([{ ...item, name: "Parado", stock: 0, sold30: 0 }], "CLP").length, 0)
    const a = stockAlerts([{ ...item, name: "Pan", stock: 0, sold30: 60 }, { ...item, name: "Leche", stock: 5, sold30: 60 }, { ...item, name: "Té", stock: 500, sold30: 60 }], "CLP")
    assert.deepEqual(a.map((x) => x.id), ["agotados", "por-agotarse"])
    assert.match(a[1].title, /Leche alcanza para 2 días/)
  })
  test("margen bajo: propone el precio que deja 30 %", () => {
    const [a] = marginAlerts([{ name: "Queso", price: 1100, cost: 1000, sold30: 10 }], "CLP")
    assert.match(text(a.detail), /véndelo a \$1\.429/)
    assert.equal(marginAlerts([{ name: "Sin costo", price: 1100, cost: 0, sold30: 10 }], "CLP").length, 0)
    assert.equal(marginAlerts([{ name: "Té", price: 900, cost: 1000, sold30: 10 }], "CLP")[0].level, "urgente")
  })
  test("pérdida, fiado y orden: lo urgente primero y después por plata", () => {
    assert.equal(lossAlert(100, 90, "CLP"), null)
    const list = sortAlerts([debtAlert([{ name: "Ana", balance: 9000, days: 31 }], 30, "CLP"), lossAlert(100, 150, "CLP"), null])
    assert.deepEqual(list.map((a) => a.id), ["mes-en-perdida", "fiado-vencido"])
  })
})

describe("métricas de suscripciones", () => {
  const now = new Date("2026-12-18T12:00:00Z")
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000)
  const sub = (o: Partial<SubRow>): SubRow => ({ businessId: "a", status: "authorized", amount: 6990, fullAmount: null, currency: "CLP", createdAt: ago(90), lastChargedAt: ago(5), cancelledAt: null, ...o })
  test("MRR: solo suscripciones vivas con un cobro, al precio normal", () => {
    const m = saasMetrics([sub({}), sub({ businessId: "b", amount: 3495, fullAmount: 6990, createdAt: ago(3) }), sub({ businessId: "c", lastChargedAt: null }), sub({ businessId: "d", status: "pending", lastChargedAt: null })], now)
    assert.equal(m.mrr, 13_980)
    assert.equal(m.arr, 167_760)
    assert.equal(m.paying, 2)
    assert.equal(m.waitingFirstCharge, 1)
  })
  test("churn: se fue quien canceló, no quien cambió de plan", () => {
    const m = saasMetrics([sub({}), sub({ businessId: "b", status: "cancelled", cancelledAt: ago(4) }), sub({ businessId: "c", status: "cancelled", cancelledAt: ago(4) }), sub({ businessId: "c", amount: 14_990, createdAt: ago(4) })], now)
    assert.equal(m.lost, 1)
    assert.equal(m.base, 3)
    assert.ok(Math.abs(m.churn! - 1 / 3) < 1e-9)
    assert.equal(saasMetrics([], now).churn, null)
  })
  test("avisa de las activas sin cobro hace más de 35 días", () => assert.equal(saasMetrics([sub({ lastChargedAt: ago(40) })], now).late, 1))
})

describe("cada negocio ve solo lo suyo", () => {
  const tag = randomUUID().slice(0, 8)
  const id = (n: string) => `prueba-radar-${tag}-${n}`
  let a = ""
  let b = ""
  before(async () => {
    for (const n of ["duena", "empleado", "otro"]) await db.user.create({ data: { id: id(n), name: n, email: `${id(n)}@ordensimple.test`, emailVerified: true } })
    const plan = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 30 * 86_400_000), onboardingCompleted: true }
    a = (await db.business.create({ data: { name: "Radar A", ...plan, members: { create: [{ userId: id("duena"), role: "OWNER" }, { userId: id("empleado"), role: "EMPLOYEE" }] } } })).id
    b = (await db.business.create({ data: { name: "Radar B", ...plan, members: { create: { userId: id("otro"), role: "OWNER" } } } })).id
    const product = await db.product.create({ data: { businessId: a, name: `Queso ${tag}`, price: 1100, cost: 1000, stock: 0, trackStock: true } })
    await db.sale.create({ data: { businessId: a, total: 11_000, date: addDays(startOfDay(new Date(), TZ), -2, TZ), items: { create: { productId: product.id, description: product.name, quantity: 10, unitPrice: 1100, unitCost: 1000, subtotal: 11_000 } } } })
    for (const [who, biz] of [["duena", a], ["empleado", a], ["otro", b]] as const)
      await db.supportTicket.create({ data: { businessId: biz, userId: id(who), topic: "duda", subject: who, messages: { create: { body: "hola", authorName: who } } } })
    await db.notification.createMany({ data: [{ businessId: a, userId: id("duena"), type: "SYSTEM", title: "de A" }, { businessId: b, userId: id("otro"), type: "SYSTEM", title: "de B" }] })
  })
  after(async () => {
    await db.subscriptionPayment.deleteMany({ where: { businessId: { in: [a, b] } } })
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.deleteMany({ where: { id: { startsWith: `prueba-radar-${tag}` } } })
    await db.$disconnect()
  })

  const scope = (businessId: string, plan: "PRO" | "FREE" = "PRO") => ({ businessId, timezone: TZ, currency: "CLP", plan, fiadoDays: 30 })
  test("el radar usa solo los datos del negocio", async () => {
    const mine = await getRadar(scope(a))
    assert.deepEqual(mine.alerts.map((x) => x.id).sort(), ["agotados", "margen-bajo"])
    assert.deepEqual((await getRadar(scope(b))).alerts, [])
  })
  test("con el plan Gratis no salen las alertas de Pro", { skip: PLANS_ENFORCED ? false : "correr con BILLING_ENABLED=true" }, async () => {
    const free = await getRadar(scope(a, "FREE"))
    assert.deepEqual(free.alerts.map((x) => x.id), ["agotados"])
    assert.equal(free.forecast, null)
  })
  test("consultas: la dueña ve las de su negocio; el empleado, solo la suya", async () => {
    const see = async (businessId: string, role: "OWNER" | "EMPLOYEE", who: string) => (await myTickets({ businessId, role, user: { id: id(who) } })).map((t) => t.subject).sort()
    assert.deepEqual(await see(a, "OWNER", "duena"), ["duena", "empleado"])
    assert.deepEqual(await see(a, "EMPLOYEE", "empleado"), ["empleado"])
    assert.deepEqual(await see(b, "OWNER", "otro"), ["otro"])
  })
  test("avisos: cada persona ve los suyos", async () => {
    assert.deepEqual((await unreadNotices(id("duena"), a)).map((n) => n.title), ["de A"])
    assert.deepEqual(await unreadNotices(id("empleado"), a), [])
  })
  test("grupos: dueños sí, empleados no, y según si venden", async () => {
    const ids = async (activity: "SELLING" | "NEVER") => (await segmentPeople({ plan: "PAID", activity, rubros: [] })).map((p) => p.userId).filter((u) => u.includes(tag))
    assert.deepEqual(await ids("SELLING"), [id("duena")])
    assert.deepEqual(await ids("NEVER"), [id("otro")])
  })
  test("el mismo cobro avisado dos veces se anota una sola vez", async () => {
    const sub = await db.subscription.create({ data: { businessId: a, externalId: id("mp"), plan: "PRO", amount: 6990, currency: "CLP", payerEmail: "x@ordensimple.test", status: "authorized" } })
    const at = new Date("2026-12-01T23:50:00Z")
    await recordPayment(sub, at)
    await recordPayment(sub, new Date("2026-12-02T03:10:00Z"))
    await recordPayment(sub, new Date("2027-01-01T23:50:00Z"))
    assert.equal(await db.subscriptionPayment.count({ where: { subscriptionId: sub.id } }), 2)
  })
})
