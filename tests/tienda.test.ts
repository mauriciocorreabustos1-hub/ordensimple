// Pruebas de la tienda online: diseño y reglas del negocio, pedidos con despacho y reservas que cambia el cliente.
// Las acciones corren de verdad contra la base LOCAL (se niegan a correr contra otra) y dejan todo como estaba al terminar.
// Correr con:  npm run test:tienda

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, mock, test } from "node:test"
import { weekdayIndex } from "@/lib/booking"
import { addDays, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { contrast } from "@/lib/links"
import { addonGroupsSchema, cartKey, pickAddons, readAddons, readCartKey } from "@/lib/addons"
import { productSchema } from "@/lib/validations"
import { can, type Permission } from "@/lib/roles"
import { deliveryProblem, hoursLines, readStoreConfig, storeInk, storeOpen, zoneFee, type StoreConfigInput } from "@/lib/store-config"
import type { ActionResult } from "@/server/actions/result"
import type { BusinessContext } from "@/server/session"

const url = process.env.DATABASE_URL ?? ""
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("Estas pruebas solo corren contra la base local (DATABASE_URL en localhost).")

// Con los límites de cada plan, como en producción (se lee al cargar las acciones, más abajo).
process.env.ENFORCE_PLANS = "true"

const TZ = "America/Santiago"
const day = (n: number) => toDateKey(addDays(new Date(), n, TZ), TZ)
const zone = { id: "maipu1", name: "Maipú", fee: 2000, min: 8000, freeFrom: 20000 }

describe("cuentas", () => {
  test("lo guardado se lee campo por campo: uno malo no borra el resto", () => {
    const c = readStoreConfig({ color: "rojo", about: "Pan de verdad", zones: [zone], sections: [{ id: "vendidos", on: false }, { id: "vendidos", on: true }] })
    assert.deepEqual([c.color, c.about, c.zones.length], ["#0f5c45", "Pan de verdad", 1])
    assert.deepEqual(c.sections.map((s) => `${s.id}:${s.on}`), ["vendidos:false", "destacados:true", "ofertas:true", "catalogo:true", "nosotros:true"])
    assert.deepEqual(readStoreConfig(null).zones, [])
    assert.equal(readStoreConfig({ instagram: "https://www.instagram.com/mi.local/?x=1" }).instagram, "mi.local")
    // Un color claro igual se lee como texto.
    for (const color of ["#ffe600", "#ffffff", "#e0a100"]) assert.ok(contrast(storeInk(color), "#ffffff") >= 4.5, color)
  })
  test("abierto o cerrado, también pasada la medianoche", () => {
    const h = { open: "19:00", close: "02:00" }
    const hours = [null, null, null, null, h, h, null]
    // Viernes 4 y sábado 5 de diciembre de 2026 (UTC-3).
    const at = (iso: string) => storeOpen(hours, new Date(`${iso}:00-03:00`), TZ)
    assert.deepEqual(at("2026-12-04T18:59"), { open: false, label: "Cerrado. Abre hoy a las 19:00" })
    assert.deepEqual(at("2026-12-04T23:30"), { open: true, label: "Abierto hasta las 02:00" })
    assert.equal(at("2026-12-06T01:59")?.open, true)
    assert.deepEqual(at("2026-12-06T02:00"), { open: false, label: "Cerrado. Abre el viernes a las 19:00" })
    assert.equal(at("2026-12-03T10:00")?.label, "Cerrado. Abre mañana a las 19:00")
    assert.equal(storeOpen(null, new Date(), TZ), null)
    assert.deepEqual(hoursLines(hours).map((l) => l.days), ["Lunes a jueves", "Viernes y sábado", "Domingo"])
  })
  test("entrega: zonas, costo y despacho gratis", () => {
    assert.deepEqual([zoneFee(zone, 19999), zoneFee(zone, 20000)], [2000, 0])
    const c = readStoreConfig({ zones: [zone], pickup: false })
    assert.ok(deliveryProblem(c, { delivery: true, zoneId: "otra", table: false }))
    assert.ok(deliveryProblem(c, { delivery: false, table: false }))
    assert.equal(deliveryProblem(c, { delivery: true, zoneId: zone.id, table: false }), null)
    assert.equal(deliveryProblem(c, { delivery: false, table: true }), null)
  })
})

describe("agregados", () => {
  const groups = [
    { id: "pan01", name: "Pan", min: 1, max: 1, options: [{ id: "nor01", name: "Normal", price: 0 }, { id: "int01", name: "Integral", price: 300 }] },
    { id: "ext01", name: "Extras", min: 0, max: 2, options: [{ id: "pal01", name: "Palta", price: 800 }, { id: "tom01", name: "Tomate", price: 500 }, { id: "may01", name: "Mayo", price: 0 }] },
  ]
  test("se revisa lo elegido y el precio sale de lo guardado", () => {
    assert.deepEqual(pickAddons(groups, ["pal01", "int01"]), { ids: ["int01", "pal01"], extra: 1100, label: "Integral, Palta" })
    assert.match((pickAddons(groups, ["pal01"]) as { error: string }).error, /Pan.*elige 1/)
    assert.match((pickAddons(groups, ["nor01", "int01"]) as { error: string }).error, /hasta 1/)
    assert.match((pickAddons(groups, ["nor01", "pal01", "tom01", "may01"]) as { error: string }).error, /hasta 2/)
    assert.match((pickAddons(groups, ["nor01", "otro1"]) as { error: string }).error, /ya no está/)
    assert.match((pickAddons(groups, ["nor01", "nor01"]) as { error: string }).error, /repetida/)
    assert.deepEqual(pickAddons([], []), { ids: [], extra: 0, label: "" })
  })
  test("lo guardado se valida y lo dañado no se usa", () => {
    assert.ok(addonGroupsSchema.safeParse(groups).success)
    assert.equal(addonGroupsSchema.safeParse([{ ...groups[0], min: 3 }]).success, false)
    assert.equal(addonGroupsSchema.safeParse([{ ...groups[0], options: [{ id: "x0001", name: "A", price: -5 }] }]).success, false)
    assert.equal(addonGroupsSchema.safeParse([groups[0], { ...groups[1], id: "pan01" }]).success, false)
    assert.equal(productSchema.safeParse({ name: "Completo", cost: 0, price: 1000, stock: 0, minStock: 0, trackStock: false, active: true, addons: [{ ...groups[0], name: "" }] }).success, false)
    assert.deepEqual(readAddons("basura"), [])
    assert.equal(readAddons([{ ...groups[1], max: 20 }])[0].max, 3)
    assert.deepEqual(readCartKey(cartKey("abc", ["int01", "pal01"])), { productId: "abc", ids: ["int01", "pal01"] })
    assert.equal(cartKey("abc"), "abc")
  })
})

describe("acciones contra la base local", () => {
  const tag = randomUUID().slice(0, 8)
  const [owner, worker] = [`prueba-tienda-${tag}`, `prueba-tienda-2-${tag}`]
  const slug = `tienda-${tag}`
  let a = ""
  let b = ""
  let ctx: BusinessContext
  class PermissionError extends Error {}
  const assertCan = (c: BusinessContext, permission: Permission) => {
    if (!can(c.role, permission)) throw new PermissionError("Sin permiso")
  }
  mock.module(new URL("../src/server/session.ts", import.meta.url).href, { namedExports: { PermissionError, assertCan, requireBusiness: async () => ctx } })
  mock.module("next/cache", { namedExports: { revalidatePath: () => {}, revalidateTag: () => {} } })
  // Cada llamada viene de otra dirección, para no topar con el límite de pedidos por persona.
  mock.module("next/headers", { namedExports: { headers: async () => new Headers({ "x-forwarded-for": `prueba-${randomUUID()}` }), cookies: async () => new Map() } })
  mock.module("next/server", { namedExports: { after: () => {} } })

  const as = async (businessId: string, role: "OWNER" | "EMPLOYEE" = "OWNER") => {
    const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, include: { settings: true } })
    ctx = { user: { id: owner, name: "Prueba" }, businessId, business, role, settings: business.settings, timezone: TZ, currency: "CLP" } as unknown as BusinessContext
  }
  const ok = (r: { ok: boolean; message?: string }) => assert.ok(r.ok, r.message)
  const no = (r: { ok: boolean; message?: string }, text: RegExp) => {
    assert.equal(r.ok, false)
    assert.match(r.message ?? "", text)
  }
  const data = <T,>(r: ActionResult<T>) => {
    ok(r)
    return (r as { data: T }).data
  }
  const configure = async (config: StoreConfigInput) => {
    const { updateStoreSettings } = await import("@/server/actions/store")
    const r = await updateStoreSettings({ enabled: true, slug, whatsapp: "+56 9 1234 5678", title: "", message: "", config })
    await as(a)
    return r
  }
  let pan = ""
  let carne = ""
  let corte = ""

  before(async () => {
    for (const id of [owner, worker]) await db.user.create({ data: { id, name: "Prueba", email: `${id}@ordensimple.test`, emailVerified: true } })
    const base = { onboardingCompleted: true, plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 86_400_000), timezone: TZ }
    a = (await db.business.create({ data: { name: "Tienda A", ...base, settings: { create: { bookingEnabled: true, bookingMinNoticeMin: 0, bookingHours: Array(7).fill({ open: "09:00", close: "12:00" }), bookingSlotMin: 60 } }, members: { create: [{ userId: owner, role: "OWNER" }, { userId: worker, role: "EMPLOYEE" }] } } })).id
    b = (await db.business.create({ data: { name: "Tienda B", ...base, settings: { create: {} } } })).id
    pan = (await db.product.create({ data: { businessId: a, name: "Pan", cost: 500, price: 1000, stock: 50 } })).id
    carne = (await db.product.create({ data: { businessId: a, name: "Asado", cost: 5000, price: 9990, stock: 10, saleUnit: "kg" } })).id
    corte = (await db.product.create({ data: { businessId: a, name: "Corte", cost: 0, price: 12000, isService: true, trackStock: false, durationMin: 60 } })).id
    await as(a)
  })
  after(async () => {
    await db.business.deleteMany({ where: { id: { in: [a, b] } } })
    await db.user.deleteMany({ where: { id: { in: [owner, worker] } } })
    await db.$disconnect()
  })

  test("guardar: solo quien puede, con plan Pro, y nada de otro negocio", async () => {
    const ajeno = await db.product.create({ data: { businessId: b, name: "Ajeno", cost: 1, price: 100, stock: 5 } })
    ok(await configure({ zones: [zone], featured: [pan, ajeno.id, pan], bookingStaff: [owner, "de-otro"], color: "#7a1f2b" }))
    const saved = readStoreConfig((await db.business.findUniqueOrThrow({ where: { id: a } })).storeConfig)
    assert.deepEqual([saved.featured, saved.bookingStaff, saved.color], [[pan], [owner], "#7a1f2b"])
    no(await configure({ banner: "https://otro-sitio.cl/foto.jpg" }), /portada/)
    // La portada de otro negocio no se puede tomar (al cambiarla se borraría la suya), ni escondiendo la carpeta propia en la dirección.
    const blob = "https://prueba.public.blob.vercel-storage.com"
    for (const path of [`/tienda/${b}/foto.webp`, `/tienda/${b}/foto.webp?/tienda/${a}/`, `/tienda/${b}/foto.webp#/tienda/${a}/`, `/x/tienda/${a}/foto.webp`, `/tienda/${a}/../${b}/foto.webp`]) no(await configure({ banner: blob + path }), /portada/)
    ok(await configure({ zones: [zone], featured: [pan], bookingStaff: [owner], color: "#7a1f2b", banner: `${blob}/tienda/${a}/foto.webp` }))
    no(await configure({ pickup: false, delivery: false }), /entrega/)
    no(await configure({ zones: [zone, zone] }), /repetidas/)
    assert.equal((await configure({ zones: [{ ...zone, name: "" }] })).ok, false)
    await as(a, "EMPLOYEE")
    const { updateStoreSettings } = await import("@/server/actions/store")
    const input = { enabled: true, slug, whatsapp: "+56 9 1234 5678", title: "", message: "" }
    assert.equal((await updateStoreSettings(input)).ok, false)
    await as(b)
    no(await updateStoreSettings(input), /otro negocio/)
    ctx.business.plan = "FREE"
    no(await updateStoreSettings({ ...input, slug: `${slug}-b` }), /plan Pro/)
    // Guardar sin el diseño (una pestaña antigua) no lo borra.
    await as(a)
    ok(await updateStoreSettings(input))
    assert.equal(readStoreConfig((await db.business.findUniqueOrThrow({ where: { id: a } })).storeConfig).color, "#7a1f2b")
  })

  test("pedido con despacho: el servidor manda en precios, mínimo, zona y costo", async () => {
    const { createWebOrder, acceptWebOrderAsSale, acceptWebOrderAsComanda } = await import("@/server/actions/store")
    ok(await configure({ zones: [zone] }))
    const order = (input: object) => createWebOrder({ slug, customerName: "Ana", customerPhone: "912345678", delivery: true, address: "Pajaritos 123", zoneId: zone.id, items: [{ productId: pan, quantity: 10 }], ...input } as Parameters<typeof createWebOrder>[0])
    no(await order({ zoneId: undefined }), /zona/)
    no(await order({ address: "" }), /dirección/)
    no(await order({ items: [{ productId: pan, quantity: 7 }] }), /mínima.*Maipú.*8\.000/)
    no(await order({ items: [{ productId: pan, quantity: 10.5 }] }), /cantidad/)
    no(await order({ items: [{ productId: pan, quantity: 51 }] }), /quedan 50/)
    // Si el total que veía el cliente no es el real, se le muestra antes de crear nada.
    const quote = await order({ expectedTotal: 10000 })
    assert.ok(quote.ok && quote.data && "changed" in quote.data)
    assert.deepEqual([quote.data.fee, quote.data.total], [2000, 12000])
    assert.equal(await db.webOrder.count({ where: { businessId: a } }), 0)
    // Por peso, con el precio redondeado al peso.
    const r = await order({ items: [{ productId: pan, quantity: 1 }, { productId: carne, quantity: 1.25 }], expectedTotal: 1000 + 12488 + 2000 })
    assert.ok(r.ok && r.data && !("changed" in r.data), r.message)
    assert.deepEqual(r.data.delivery, { address: "Pajaritos 123", zone: "Maipú", fee: 2000 })
    const saved = await db.webOrder.findFirstOrThrow({ where: { businessId: a } })
    assert.deepEqual([saved.total, saved.deliveryFee, saved.zoneName, saved.address], [15488, 2000, "Maipú", "Pajaritos 123"])
    // Al aceptarlo, la venta incluye el despacho y descuenta el stock.
    assert.equal((await acceptWebOrderAsComanda(saved.id)).ok, false)
    await as(b)
    assert.equal((await acceptWebOrderAsSale(saved.id, "CASH")).ok, false)
    await as(a)
    ok(await acceptWebOrderAsSale(saved.id, "CASH"))
    assert.equal((await acceptWebOrderAsSale(saved.id, "CASH")).ok, false)
    const sale = await db.sale.findFirstOrThrow({ where: { businessId: a }, include: { items: true } })
    assert.equal(sale.total, 15488)
    assert.ok(sale.items.some((i) => i.description === "Despacho a Maipú" && i.unitPrice === 2000))
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: carne } })).stock, 8.75)
    // Desde el monto indicado, el despacho sale gratis; al retirar no se cobra.
    const free = await order({ items: [{ productId: pan, quantity: 20 }], expectedTotal: 20000 })
    assert.ok(free.ok && free.data && !("changed" in free.data) && free.data.delivery?.fee === 0, free.message)
    ok(await order({ delivery: false, zoneId: undefined, address: undefined, items: [{ productId: pan, quantity: 1 }], expectedTotal: 1000 }))
  })

  test("pedido con agregados: el servidor revisa las opciones, cobra su precio y cuenta el stock junto", async () => {
    const { createWebOrder, acceptWebOrderAsSale } = await import("@/server/actions/store")
    const addons = [
      { id: "pan01", name: "Pan", min: 1, max: 1, options: [{ id: "nor01", name: "Normal", price: 0 }, { id: "int01", name: "Integral", price: 300 }] },
      { id: "ext01", name: "Extras", min: 0, max: 2, options: [{ id: "pal01", name: "Palta", price: 800 }, { id: "tom01", name: "Tomate", price: 500 }] },
    ]
    const completo = (await db.product.create({ data: { businessId: a, name: "Completo", cost: 900, price: 2500, stock: 3, addons } })).id
    const order = (items: { productId: string; quantity: number; addons?: string[] }[]) => createWebOrder({ slug, customerName: "Ana", delivery: false, items })
    no(await order([{ productId: completo, quantity: 1 }]), /Completo.*Pan.*elige 1/)
    no(await order([{ productId: completo, quantity: 1, addons: ["nor01", "zzz01"] }]), /ya no está/)
    no(await order([{ productId: completo, quantity: 1, addons: ["int01", "pal01"] }, { productId: completo, quantity: 1, addons: ["pal01", "int01"] }]), /repetidos/)
    // Dos líneas del mismo producto: el stock (3) se cuenta sumando las dos.
    no(await order([{ productId: completo, quantity: 2, addons: ["int01", "pal01"] }, { productId: completo, quantity: 2, addons: ["nor01"] }]), /quedan 3/)
    const r = await order([{ productId: completo, quantity: 2, addons: ["pal01", "int01"] }, { productId: completo, quantity: 1, addons: ["nor01"] }])
    assert.ok(r.ok && r.data && !("changed" in r.data), r.message)
    assert.deepEqual(r.data.items.map((i) => [i.name, i.unitPrice, i.quantity]), [["Completo (Integral, Palta)", 3600, 2], ["Completo (Normal)", 2500, 1]])
    assert.equal(r.data.total, 9700)
    const saved = await db.webOrder.findFirstOrThrow({ where: { businessId: a, total: 9700 } })
    ok(await acceptWebOrderAsSale(saved.id, "CASH"))
    const sale = await db.sale.findFirstOrThrow({ where: { businessId: a, total: 9700 }, include: { items: true } })
    assert.deepEqual(sale.items.map((i) => i.description).sort(), ["Completo (Integral, Palta)", "Completo (Normal)"])
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: completo } })).stock, 0)
  })

  test("sin despacho, sin retiro o cerrado", async () => {
    const { createWebOrder } = await import("@/server/actions/store")
    const order = (delivery: boolean) => createWebOrder({ slug, customerName: "Ana", delivery, address: delivery ? "Pajaritos 123" : undefined, items: [{ productId: pan, quantity: 1 }] })
    ok(await configure({ delivery: false }))
    no(await order(true), /despachos/)
    ok(await configure({ pickup: false }))
    no(await order(false), /solo hace despachos/)
    // Cerrado ahora: abre solo mañana.
    const hours = Array.from({ length: 7 }, (_, i) => (i === weekdayIndex(day(1)) ? { open: "10:00", close: "11:00" } : null))
    ok(await configure({ hours, ordersWhenClosed: false }))
    no(await order(false), /mañana a las 10:00/)
    ok(await configure({ hours, ordersWhenClosed: true }))
    ok(await order(false))
  })

  test("reservas: sin dobles, y el cliente cambia o cancela según las reglas", async () => {
    const { createBooking, getBookingSlots } = await import("@/server/actions/booking")
    const { cancelMyBooking, getMyBookingSlots, rescheduleMyBooking } = await import("@/server/actions/my-booking")
    ok(await configure({ bookingStaff: [worker], bookingAutoConfirm: true, bookingChangeHours: 2 }))
    const d = day(3)
    const times = async () => data(await getBookingSlots({ slug, productId: corte, day: d })).times
    assert.deepEqual(await times(), ["09:00", "10:00", "11:00"])
    const book = (time: string, phone: string) => createBooking({ slug, productId: corte, day: d, time, customerName: "Ana", customerPhone: phone })
    // Dos personas a la vez por la única hora: solo una la toma.
    const both = await Promise.all([book("09:00", "+56911111111"), book("09:00", "+56922222222")])
    assert.equal(both.filter((r) => r.ok).length, 1)
    const mine = data(both.find((r) => r.ok)!)
    assert.equal(mine.confirmed, true)
    assert.deepEqual(await times(), ["10:00", "11:00"])
    const other = data(await book("10:00", "+56933333333"))
    // Al cambiarla no se puede tomar una ocupada; su propia hora sí aparece.
    assert.deepEqual(data(await getMyBookingSlots(mine.manage, d)).times, ["09:00", "11:00"])
    no(await rescheduleMyBooking(mine.manage, d, "10:00"), /tomar esa hora/)
    ok(await rescheduleMyBooking(mine.manage, d, "11:00"))
    assert.deepEqual(await times(), ["09:00"])
    ok(await cancelMyBooking(mine.manage))
    no(await cancelMyBooking(mine.manage), /ya no se puede/)
    assert.deepEqual(await times(), ["09:00", "11:00"])
    no(await cancelMyBooking("a".repeat(24)), /no encontrada/)
    // Con menos anticipación de la que pide el negocio, o si no lo permite, no.
    ok(await configure({ bookingStaff: [worker], bookingChangeHours: 168 }))
    no(await cancelMyBooking(other.manage), /168 horas/)
    ok(await configure({ bookingStaff: [worker], bookingChanges: false }))
    no(await rescheduleMyBooking(other.manage, d, "11:00"), /ya no se puede/)
  })

  test("resultados: solo lo de este negocio", async () => {
    const { getStoreStats } = await import("@/server/queries/store-stats")
    const event = (businessId: string, kind: "VIEW" | "PRODUCT", visitor: string, productId?: string) => ({ businessId, kind, visitor, productId, source: kind === "VIEW" ? "qr" : null, device: "mobile" })
    await db.storeEvent.createMany({ data: [event(a, "VIEW", "v1"), event(a, "VIEW", "v1"), event(a, "VIEW", "v2"), event(a, "PRODUCT", "v2", pan), event(b, "VIEW", "v3")] })
    const s = await getStoreStats(a, TZ)
    assert.deepEqual([s.visits, s.product, s.conversion, s.sources, s.viewed], [2, 1, null, [{ source: "qr", count: 3 }], [{ name: "Pan", count: 1 }]])
    assert.equal(s.orders, await db.webOrder.count({ where: { businessId: a } }))
    assert.equal(s.bookings, 1)
    assert.equal((await getStoreStats(b, TZ)).orders, 0)
  })
})
