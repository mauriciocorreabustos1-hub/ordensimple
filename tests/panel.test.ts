import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { countGoal, pointsTrend, rateGoal, trend } from "@/lib/admin-goals"
import { adminRange } from "@/lib/admin-range"
import { ADMIN_GROUPS, ADMIN_SECTIONS, LEGACY_HASHES } from "@/lib/admin-sections"
import { customerKind } from "@/lib/customer-kind"
import { HEALTH_PARTS, healthScore, type HealthInput } from "@/lib/health-score"
import { maskCode, maskEmail, maskText } from "@/lib/mask"
import { reconcile, type ReconcileBusiness, type ReconcileSub } from "@/lib/reconcile"
import { verifySvix } from "@/lib/svix"

const NOW = new Date("2026-12-18T15:00:00Z")
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

// ─── Permisos ───────────────────────────────────────────────────────────────

/** Cuerpo de cada función exportada de un archivo de acciones. */
const exported = (file: string) =>
  readFileSync(file, "utf8")
    .split(/^export async function /m)
    .slice(1)
    .map((part) => ({ name: part.slice(0, part.search(/[(<]/)), body: part.split(/^(?:async )?function |^export /m)[0] }))

test("cada acción del panel comprueba en el servidor que sea un administrador", () => {
  const dir = "src/server/actions"
  const files = ["admin", "admin-customers", "announcements", "expired-plans", "licenses", "sales-reminders", "sellers"]
  let total = 0
  for (const f of files)
    for (const fn of exported(join(dir, `${f}.ts`))) {
      // Las usa cada cliente en su propio negocio (cerrar un aviso, escribir el código de su vendedor): no son del panel.
      if (["dismissNotice", "applySellerCode"].includes(fn.name)) continue
      total++
      assert.match(fn.body, /await require(Owner)?Admin\(\)/, `${f}.ts: ${fn.name} no comprueba permisos`)
    }
  assert.ok(total > 25)
  for (const fn of exported(join(dir, "support.ts"))) if (/^(answer|close)Ticket$/.test(fn.name)) assert.match(fn.body, /await requireAdmin\(\)/, fn.name)
})

test("cada vista del panel comprueba permisos por su cuenta", () => {
  const pages = readdirSync("src/app/admin", { recursive: true, encoding: "utf8" }).filter((p) => /(page|route)\.tsx?$/.test(p))
  assert.ok(pages.length >= 17)
  for (const p of pages) assert.match(readFileSync(join("src/app/admin", p), "utf8"), /await requireAdmin\(\)/, p)
})

test("cada vista del menú existe y los enlaces antiguos llevan a una vista real", () => {
  const hrefs = Object.values(ADMIN_SECTIONS).map((s) => s.href)
  for (const id of ADMIN_GROUPS.flatMap((g) => [...g.items])) assert.ok(readFileSync(join("src/app", ADMIN_SECTIONS[id].href, "page.tsx"), "utf8"))
  for (const target of Object.values(LEGACY_HASHES)) assert.ok(hrefs.includes(target.split("#")[0]), target)
})

// ─── Datos tapados ──────────────────────────────────────────────────────────

test("correos y códigos quedan tapados, también dentro de un texto", () => {
  assert.equal(maskEmail("maria.soto@gmail.com"), "ma•••@gmail.com")
  assert.equal(maskEmail("ana@x.cl"), "a•••@x.cl")
  assert.equal(maskEmail("sin arroba"), "•••")
  assert.equal(maskCode("OS-PRO-K7QM-4T9X"), "OS-PRO-••••-4T9X")
  assert.equal(maskText("Envió OS-PRO-K7QM-4T9X a maria.soto@gmail.com."), "Envió OS-PRO-••••-4T9X a ma•••@gmail.com.")
})

// ─── Tipo de cliente ────────────────────────────────────────────────────────

const business = { isTest: false, plan: "PRO" as const, planExpiresAt: ago(-20), licenseCodeId: null as string | null, subscriptions: [] as { status: string; lastChargedAt: Date | null }[] }

test("tipo de cliente: paga, dejó de pagar, permanente, regalado, gratis y prueba", () => {
  const kind = (b: Partial<typeof business>) => customerKind({ ...business, ...b }, NOW)
  assert.equal(kind({ subscriptions: [{ status: "authorized", lastChargedAt: ago(3) }] }), "PAYING")
  assert.equal(kind({ subscriptions: [{ status: "authorized", lastChargedAt: null }] }), "GIFT")
  assert.equal(kind({ subscriptions: [{ status: "cancelled", lastChargedAt: ago(10) }] }), "ENDING")
  assert.equal(kind({ licenseCodeId: "x" }), "LICENSE")
  assert.equal(kind({}), "GIFT")
  assert.equal(kind({ planExpiresAt: ago(1) }), "FREE")
  assert.equal(kind({ isTest: true, subscriptions: [{ status: "authorized", lastChargedAt: ago(3) }] }), "TEST")
})

// ─── Salud ──────────────────────────────────────────────────────────────────

const best: HealthInput = { ageDays: 200, daysSinceSale: 0, daysSinceSeen: 0, activeDays30: 26, sales30: 300, salesPrev30: 280, breadth: 5 }

test("salud: los extremos dan 100 y 0, y cada nivel parte donde dice", () => {
  assert.equal(Object.values(HEALTH_PARTS).reduce((a, b) => a + b, 0), 100)
  assert.equal(healthScore(best).score, 100)
  assert.equal(healthScore(best).level, "SANA")
  const gone = healthScore({ ...best, daysSinceSale: 60, daysSinceSeen: 60, activeDays30: 0, sales30: 0, breadth: 0 })
  assert.equal(gone.score, 0)
  assert.equal(gone.level, "RIESGO")
  assert.match(gone.reason, /60 días sin anotar ventas/)
})

test("salud: quien nunca vendió no es “en riesgo”, es nueva o sin partir", () => {
  const never = { ...best, daysSinceSale: null, activeDays30: 0, sales30: 0, salesPrev30: 0 }
  assert.equal(healthScore({ ...never, ageDays: 3 }).level, "NUEVA")
  assert.equal(healthScore({ ...never, ageDays: 14 }).level, "SIN_PARTIR")
})

test("salud: una caída fuerte de ventas baja el puntaje y lo explica", () => {
  const r = healthScore({ ...best, sales30: 90, salesPrev30: 300 })
  assert.ok(r.score < 100)
  assert.match(r.reason, /70% menos ventas/)
})

// ─── Conciliación ───────────────────────────────────────────────────────────

const sub = (s: Partial<ReconcileSub> = {}): ReconcileSub => ({
  id: "s1", plan: "PRO", status: "authorized", amount: 9990, fullAmount: null, currency: "CLP", lastChargedAt: ago(5), cancelledAt: null, payments: [{ amount: 9990, chargedAt: ago(5) }], ...s,
})
const shop = (subs: ReconcileSub[], b: Partial<ReconcileBusiness> = {}): ReconcileBusiness => ({ id: "b1", name: "Almacén", ownerId: "u1", plan: "PRO", planExpiresAt: ago(-25), subscriptions: subs, ...b })
const kinds = (b: ReconcileBusiness) => reconcile([b], NOW).map((i) => i.kind)

test("conciliación: lo que calza no genera avisos", () => {
  assert.deepEqual(kinds(shop([sub()])), [])
  // Primer mes con descuento.
  assert.deepEqual(kinds(shop([sub({ amount: 6993, fullAmount: 9990, payments: [{ amount: 6993, chargedAt: ago(5) }] })])), [])
  // Nunca pagó: no hay nada que cruzar.
  assert.deepEqual(kinds(shop([sub({ lastChargedAt: null, payments: [] })], { plan: "FREE" })), [])
})

test("conciliación: detecta cada descuadre", () => {
  assert.deepEqual(kinds(shop([sub({ payments: [] })])), ["sin_registro"])
  assert.deepEqual(kinds(shop([sub()], { plan: "FREE" })), ["sin_plan"])
  assert.deepEqual(kinds(shop([sub({ lastChargedAt: ago(40), payments: [{ amount: 9990, chargedAt: ago(40) }] })])), ["atrasado"])
  assert.deepEqual(kinds(shop([sub(), sub({ id: "s2" })])), ["doble"])
  assert.deepEqual(kinds(shop([sub({ payments: [{ amount: 5000, chargedAt: ago(5) }, { amount: 9990, chargedAt: ago(35) }] })])), ["monto"])
  assert.deepEqual(kinds(shop([sub({ status: "cancelled", cancelledAt: ago(10) })])), ["despues_de_baja"])
})

// ─── Período ────────────────────────────────────────────────────────────────

test("período: 30 días por defecto, fechas al revés, futuras o inventadas", () => {
  const d = adminRange({}, 30, NOW)
  assert.deepEqual([d.desde, d.hasta, d.days], ["2026-11-19", "2026-12-18", 30])
  // Hoy va a medias: el período anterior llega hasta la misma hora. Uno ya cerrado se compara entero.
  assert.equal(d.previous.to.getTime() - d.previous.from.getTime(), NOW.getTime() - d.from.getTime())
  const closed = adminRange({ desde: "2026-11-01", hasta: "2026-11-30" }, 30, NOW)
  assert.equal(closed.previous.to.getTime(), closed.from.getTime())
  const r = adminRange({ desde: "2026-12-10", hasta: "2026-12-01" }, 30, NOW)
  assert.deepEqual([r.desde, r.hasta, r.days], ["2026-12-01", "2026-12-10", 10])
  assert.equal(adminRange({ hasta: "2030-01-01" }, 30, NOW).hasta, "2026-12-18")
  assert.equal(adminRange({ desde: "'; DROP" }, 30, NOW).desde, "2026-11-19")
  assert.ok(adminRange({ desde: "1990-01-01" }, 30, NOW).days <= 800)
  // Cruza el cambio de hora de septiembre en Chile.
  assert.equal(adminRange({ desde: "2026-09-01", hasta: "2026-09-30" }, 30, NOW).days, 30)
})

// ─── Comparaciones y metas ──────────────────────────────────────────────────

test("cambio frente al período anterior: porcentaje, unidades con cifras chicas y puntos", () => {
  assert.deepEqual(trend(15, 10), { label: "+50%", tone: "up" })
  assert.deepEqual(trend(5, 10), { label: "−50%", tone: "down" })
  assert.deepEqual(trend(3, 2), { label: "+1", tone: "up" })
  assert.deepEqual(trend(4, 4), { label: "igual", tone: "same" })
  assert.deepEqual(trend(9990, 0, true), { label: "antes $0", tone: "up" })
  assert.deepEqual(pointsTrend(25, 100, 20, 100), { label: "+5 puntos", tone: "up" })
  assert.deepEqual(pointsTrend(1, 4, 3, 3), { label: "antes 3 de 3", tone: "same" })
  assert.equal(pointsTrend(1, 4, 0, 0), null)
  assert.deepEqual(trend(980, 20), { label: "×49", tone: "up" })
})

test("metas: ritmo del mes, porcentaje que falta y meses sin datos", () => {
  assert.equal(countGoal(40, 40, 10, 30).status, "lograda")
  assert.equal(countGoal(20, 40, 10, 30).status, "en-ritmo")
  const late = countGoal(5, 40, 10, 30)
  assert.equal(late.status, "atrasada")
  assert.match(late.note, /cierra en 15\. Faltan 35/)
  assert.equal(countGoal(0, 40, 0.5, 30).status, "sin-datos")
  assert.equal(rateGoal(0, 0, 30).status, "sin-datos")
  assert.equal(rateGoal(3, 10, 30).status, "lograda")
  assert.match(rateGoal(2, 10, 30).note, /Falta 1 persona para llegar a 30%/)
})

// ─── Avisos de Resend ───────────────────────────────────────────────────────

test("avisos de Resend: solo se aceptan con firma válida y reciente", () => {
  const key = Buffer.from("una-clave-de-prueba")
  const secret = `whsec_${key.toString("base64")}`
  const body = '{"type":"email.delivered"}'
  const at = Math.floor(NOW.getTime() / 1000)
  const sign = (t: number) => `v1,${createHmac("sha256", key).update(`msg_1.${t}.${body}`).digest("base64")}`
  const h = { id: "msg_1", timestamp: String(at), signature: sign(at) }
  assert.equal(verifySvix(secret, h, body, NOW.getTime()), true)
  assert.equal(verifySvix(secret, { ...h, signature: `v1,AAAA ${h.signature}` }, body, NOW.getTime()), true)
  assert.equal(verifySvix(secret, h, `${body} `, NOW.getTime()), false)
  assert.equal(verifySvix(secret, { ...h, signature: null }, body, NOW.getTime()), false)
  const old = at - 3600
  assert.equal(verifySvix(secret, { id: "msg_1", timestamp: String(old), signature: sign(old) }, body, NOW.getTime()), false)
})
