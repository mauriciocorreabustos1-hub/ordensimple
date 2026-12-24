// Pruebas de los avisos: recordatorios de pagos, resumen del día, marcar como listo, actividad reciente y buscador.
// Corren contra la base LOCAL, sin mandar correos, y limpian al terminar.
// Correr con:  npm run test:avisos

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { db } from "@/lib/db"
import { alertAction } from "@/lib/alert-actions"
import { dueText, remindToday } from "@/lib/payment-reminders"
import { can, type Permission } from "@/lib/roles"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

const TZ = "America/Santiago"
/** Día D de junio de 2026 a las 8 de la mañana en Chile, la hora de la tarea diaria. */
const june = (d: number, h = 12) => new Date(Date.UTC(2026, 5, d, h))

describe("cuándo se recuerda un pago", () => {
  const due = june(20, 15)
  /** Los días de junio en que se avisa, corriendo todos los días. */
  const days = (lead: number, skip: number[] = [], until = 20) => {
    let last: Date | null = null
    const out: number[] = []
    for (let d = 8; d <= until; d++) {
      if (skip.includes(d) || !remindToday(due, last, lead, june(d), TZ)) continue
      out.push(d)
      last = june(d)
    }
    return out
  }
  test("una vez con la anticipación elegida y otra el mismo día", () => {
    assert.deepEqual([days(0), days(1), days(3), days(7)], [[20], [19, 20], [17, 20], [13, 20]])
  })
  test("si la tarea no corrió un día, avisa al siguiente; atrasado, cada 3 días", () => {
    assert.deepEqual(days(3, [17]), [18, 20])
    assert.deepEqual(days(1, [], 27), [19, 20, 23, 26])
  })
  test("textos y botones", () => {
    assert.deepEqual([-1, -2, 0, 1, 3].map(dueText), ["venció hace 1 día", "venció hace 2 días", "vence hoy", "vence mañana", "vence en 3 días"])
    assert.deepEqual([alertAction("/dashboard/proveedores#pagos"), alertAction("/dashboard/clientes"), alertAction(null)], ["Ver pagos", "Cobrar", "Abrir"])
  })
})

describe("avisos de un negocio", () => {
  const tag = randomUUID().slice(0, 8)
  const owner = `prueba-avisos-${tag}`
  const worker = `prueba-avisos-emp-${tag}`
  let id = ""
  let other = ""
  let ctx: BusinessContext
  const emails: { to: string; subject: string; text?: string }[] = []
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError()
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx, requireUser: async () => ctx.user } })
  mock.module(new URL("../src/lib/email.ts", import.meta.url).href, { namedExports: { sendEmail: async () => ({ ok: true }), sendEmailBatch: async (list: typeof emails) => (emails.push(...list), { sent: list.length, failed: 0 }) } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })

  mock.module("next/navigation", { namedExports: { redirect: () => {} } })

  const as = async (role: "OWNER" | "EMPLOYEE" = "OWNER", businessId = id) => {
    const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, include: { settings: true } })
    ctx = { user: { id: role === "OWNER" ? owner : worker, name: "Prueba" }, businessId, business, role, settings: business.settings, timezone: TZ, currency: "CLP" } as unknown as BusinessContext
  }
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const alerts = async (userId = owner) => (await db.notification.findMany({ where: { businessId: id, userId, type: "ALERT" }, orderBy: { createdAt: "asc" } })).map((n) => ({ title: n.title, body: n.body?.replace(/\s/g, " "), url: n.url }))
  const run = async (now: Date) => {
    emails.length = 0
    const { sendBusinessAlerts } = await import("@/server/business-alerts")
    return sendBusinessAlerts(now, id)
  }

  before(async () => {
    await db.user.createMany({ data: [owner, worker].map((u) => ({ id: u, name: "Prueba", email: `${u}@ordensimple.test`, emailVerified: true })) })
    const plan = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), onboardingCompleted: true }
    id = (await db.business.create({ data: { name: "Avisos", type: "Panadería", ...plan, members: { create: [{ userId: owner, role: "OWNER" }, { userId: worker, role: "EMPLOYEE" }] }, settings: { create: { chargesVat: true, noSalesReminder: false, monthlyReport: false, paymentReminderDays: 3 } } } })).id
    other = (await db.business.create({ data: { name: "Otro", ...plan, members: { create: { userId: owner, role: "OWNER" } } } })).id
    await as()
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [id, other] } } })
    await db.user.deleteMany({ where: { id: { in: [owner, worker] } } })
    await db.$disconnect()
  })

  test("pagos: proveedor, gasto fijo y cuota en un solo aviso, sin repetir y solo a quien administra", async () => {
    await db.payable.create({ data: { businessId: id, description: "Harina", amount: 90_000, paidAmount: 10_000, dueDate: june(12, 16) } })
    await db.fixedExpense.create({ data: { businessId: id, description: "Arriendo", amount: 300_000, day: 12, automatic: true, lastMonth: "2026-05" } })
    await db.loan.create({ data: { businessId: id, lender: "Banco", balance: 500_000, installment: 50_000, dueDay: 11 } })
    await run(june(5))
    assert.deepEqual(await alerts(), [], "todavía falta más de 3 días")
    assert.equal((await run(june(9))).payables, 1)
    assert.deepEqual(await alerts(), [{ title: "3 pagos por vencer", body: "Cuota Banco $50.000 (vence en 2 días), Harina $80.000 (vence en 3 días) y 1 más", url: "/dashboard#caja" }])
    assert.deepEqual([emails.length, emails[0].subject], [1, "Tienes 3 pagos por vencer"])
    assert.equal((await run(june(10))).payables, 0, "al día siguiente no se repite")
    await run(june(11))
    assert.deepEqual((await alerts()).map((a) => [a.body, a.url]), [["Cuota Banco $50.000 (vence hoy)", "/dashboard/balance"]], "reemplaza al anterior")
    assert.deepEqual(await alerts(worker), [])
  })

  test("pagos: el impuesto del mes también se recuerda, y se puede apagar todo", async () => {
    await db.sale.create({ data: { businessId: id, total: 119_000, date: june(10), createdAt: june(10), createdById: owner, items: { create: { description: "Pan especial", quantity: 1, unitPrice: 119_000, subtotal: 119_000 } } } })
    await db.payable.updateMany({ where: { businessId: id }, data: { paidAt: june(12) } })
    const july = (d: number) => new Date(Date.UTC(2026, 6, d, 12))
    const { updatePreferences } = await import("@/server/actions/settings")
    ok(await updatePreferences({ paymentReminders: false }))
    assert.equal((await run(july(17))).payables, 0)
    ok(await updatePreferences({ paymentReminders: true }))
    await run(july(17))
    const [last] = (await alerts()).slice(-1)
    assert.match(last.body!, /^F29 de junio \$[\d.]+ \(vence en \d días?\)$/)
    assert.equal(last.url, "/dashboard/resultados")
    assert.equal((await updatePreferences({ paymentReminderDays: 5 as 3 })).ok, false)
    await as("EMPLOYEE")
    assert.equal((await updatePreferences({ paymentReminders: false })).ok, false)
    await as()
  })

  test("resumen del día: apagado al partir; una vez, con las cifras de ayer, y nada si no hubo movimiento", async () => {
    await db.notification.deleteMany({ where: { businessId: id } })
    assert.equal((await run(june(11))).daily, 0)
    const { updatePreferences } = await import("@/server/actions/settings")
    ok(await updatePreferences({ dailySummary: true }))
    await db.expense.create({ data: { businessId: id, description: "Levadura", amount: 9_000, date: june(10), createdById: owner } })
    await db.sale.create({ data: { businessId: id, total: 100_000, date: june(3), createdById: owner } })
    assert.equal((await run(june(11))).daily, 1)
    const mail = emails.find((e) => e.subject.startsWith("Ayer"))
    assert.equal(mail?.subject.replace(/\s/g, " "), "Ayer en Avisos: vendiste $119.000")
    assert.match(mail!.text!.replace(/\s+/g, " "), /Gastos: \$9\.000 Ventas menos gastos: \$110\.000 Vendiste 19% más que el miércoles anterior/)
    const [note] = (await alerts()).filter((a) => a.title.startsWith("Ayer"))
    assert.deepEqual(note, { title: "Ayer vendiste $119.000", body: "1 venta y $9.000 en gastos. El miércoles anterior vendiste $100.000.", url: "/dashboard/reportes?desde=2026-06-10&hasta=2026-06-10" })
    assert.equal((await run(june(11, 14))).daily, 0, "no se repite el mismo día")
    assert.equal((await run(june(12))).daily, 0, "un día vacío no se avisa")
  })

  test("listo y deshacer: solo los propios, y desaparecen del contador", async () => {
    const { notifyPeople } = await import("@/server/push")
    const { openAlerts, unseenAlerts } = await import("@/server/queries/my-alerts")
    const { setAlertsDone } = await import("@/server/actions/alerts")
    await db.notification.deleteMany({ where: { businessId: id } })
    await notifyPeople(id, [owner, worker], { title: "Stock bajo", body: "Pan", url: "/dashboard/inventario", tag: "stock" })
    await notifyPeople(id, [owner], { title: "Stock bajo", body: "Pan y queso", url: "/dashboard/inventario", tag: "stock" })
    assert.deepEqual([(await alerts()).length, (await alerts(worker)).length], [1, 1], "el nuevo reemplaza solo el de esa persona")
    const mine = await db.notification.findFirstOrThrow({ where: { businessId: id, userId: owner } })
    await as("EMPLOYEE")
    ok(await setAlertsDone([mine.id], true))
    await as("OWNER", other)
    ok(await setAlertsDone([mine.id], true))
    await as()
    assert.equal(await unseenAlerts(owner, id), 1, "ni otra persona ni desde otro negocio")
    ok(await setAlertsDone([mine.id], true))
    assert.deepEqual([await unseenAlerts(owner, id), (await openAlerts(owner, id)).length], [0, 0])
    ok(await setAlertsDone([mine.id], false))
    assert.equal((await openAlerts(owner, id)).length, 1)
    assert.equal((await setAlertsDone([], true)).ok, false)
  })

  test("actividad reciente: lo último primero, con quién lo hizo, y solo de este negocio", async () => {
    const { getRecentActivity } = await import("@/server/queries/recent-activity")
    const rosa = await db.customer.create({ data: { businessId: id, name: "Rosa" } })
    await db.customerPayment.create({ data: { businessId: id, customerId: rosa.id, amount: 5_000, createdById: worker } })
    await db.activityLog.create({ data: { businessId: id, userName: "Prueba", area: "ventas", summary: "Eliminó una venta" } })
    const rows = await getRecentActivity(id, TZ, "CLP", 10)
    assert.deepEqual(rows.slice(0, 2).map((r) => r.title.replace(/\s/g, " ")), ["Eliminó una venta", "Rosa abonó $5.000"])
    assert.deepEqual([rows[1].who, rows[1].href], ["Prueba", `/dashboard/clientes/${rosa.id}`])
    assert.deepEqual(rows.map((r) => r.at.getTime()), rows.map((r) => r.at.getTime()).sort((a, b) => b - a))
    assert.equal((await getRecentActivity(id, TZ, "CLP", 2)).length, 2)
    assert.deepEqual(await getRecentActivity(other, TZ, "CLP"), [])
  })

  test("buscador: ventas, pedidos, citas y pagos, por nombre o monto, según permisos", async () => {
    const { searchBusiness } = await import("@/server/actions/search")
    const find = async (t: string) => (await searchBusiness(t)).map((h) => `${h.group}: ${h.title}`)
    const at = new Date()
    await db.payable.create({ data: { businessId: id, description: "Cajas", amount: 45_500, dueDate: at } })
    await db.webOrder.create({ data: { businessId: id, customerName: "Elena Soto", items: [], total: 45_500, trackToken: `t-${tag}` } })
    await db.appointment.create({ data: { businessId: id, customerName: "Elena Soto", serviceName: "Corte", price: 1, startAt: at, endAt: at } })
    assert.deepEqual(await find("119.000"), ["Ventas: Pan especial"])
    assert.deepEqual(await find("especial pan"), ["Ventas: Pan especial"])
    assert.deepEqual(await find("elena"), ["Pedidos web: Pedido de Elena Soto", "Citas: Elena Soto, Corte"])
    assert.deepEqual(await find("$45.500"), ["Pedidos web: Pedido de Elena Soto", "Por pagar: Cajas"])
    await as("EMPLOYEE")
    assert.deepEqual(await find("cajas"), [], "lo que se debe a proveedores no lo ve un empleado")
    await as("OWNER", other)
    assert.deepEqual([await find("elena"), await find("119000"), await find("especial")], [[], [], []])
    await as()
  })

  test("al pasar a empleado se borran los avisos con cifras del negocio", async () => {
    const { changeMemberRole } = await import("@/server/actions/team")
    const m = await db.businessMember.update({ where: { businessId_userId: { businessId: id, userId: worker } }, data: { role: "ADMIN" } })
    assert.ok((await alerts(worker)).length)
    const own = (await alerts()).length
    ok(await changeMemberRole(m.id, "EMPLOYEE"))
    assert.deepEqual([(await alerts(worker)).length, (await alerts()).length], [0, own])
  })
})
