"use server"

import { randomBytes, randomUUID } from "node:crypto"
import { put } from "@vercel/blob"
import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { after } from "next/server"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { businessManagers, notifyPeople } from "@/server/push"
import { isFoodBusiness } from "@/lib/business-kind"
import { canUseFeature, effectivePlan } from "@/lib/plans"
import { ORDER_STAGES, RESERVED_SLUGS, type OrderStage } from "@/lib/store"
import { idSchema, paymentMethod as paymentMethodSchema, storeSettingsSchema, webOrderSchema, type StoreSettingsInput, type WebOrderInput } from "@/lib/validations"
import { allowAttempt } from "@/server/rate-limit"
import { availableStock, COMBO_STOCK } from "@/lib/combos"
import { applyStock, buildLines, lineData, linkPromotions, MAX_TOTAL, promotionsFor } from "@/server/sale-core"
import { couponAmount, findCoupon } from "@/server/coupons"
import { webCustomer } from "@/server/web-customer"
import { storeTables } from "@/server/store-tables"
import { mustPayOnline, storePayRule } from "@/server/mp-marketplace"
import { sendOrderConfirmation } from "@/server/order-email"
import { assertCan, requireBusiness } from "@/server/session"
import { earnLoyalty } from "@/server/loyalty"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"
import { notifyIntegrations } from "@/server/webhooks"
import { ID } from "@/lib/api-v1"
import { parseImageDataUrl } from "@/lib/image-data"
import { deletePhoto, isOurPhoto, photosConfigured } from "@/server/product-photos"
import { deliveryProblem, minimumFor, readStoreConfig, storeOpen, zoneFee } from "@/lib/store-config"
import { allowsDecimals, lineTotal, validQuantity } from "@/lib/units"
import { cartKey, pickAddons, readAddons, withAddons } from "@/lib/addons"

const PRO_ONLY = "La tienda online es parte del plan Pro."

/** Portada subida por este negocio: se mira la ruta exacta del archivo, no si el texto aparece en alguna parte de la dirección. */
function isOwnBanner(url: string, businessId: string) {
  if (!isOurPhoto(url)) return false
  const u = new URL(url)
  return !u.search && !u.hash && !u.username && new RegExp(`^/tienda/${businessId}/[\\w-]+\\.(webp|jpg|png)$`).test(u.pathname)
}

/** El dueño o un administrador activa la tienda y elige su dirección y su WhatsApp. */
export async function updateStoreSettings(input: StoreSettingsInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = storeSettingsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { enabled, slug, whatsapp, title, message, config } = parsed.data
  try {
    assertCan(ctx, "settings:manage")
    if (!canUseFeature(ctx.business.plan, "store")) return { ok: false, message: PRO_ONLY }
    if (RESERVED_SLUGS.has(slug)) return { ok: false, message: "Esa dirección no se puede usar. Prueba con el nombre de tu negocio." }
    // Tampoco se puede tomar la dirección que otro negocio usó antes: sus enlaces viejos siguen llevando a él.
    const taken = await db.business.findFirst({
      where: { id: { not: ctx.businessId }, OR: [{ storeSlug: slug }, { storeOldSlugs: { has: slug } }] },
      select: { id: true },
    })
    if (taken) return { ok: false, message: "Esa dirección ya la usa otro negocio. Prueba agregando tu comuna (ej.: almacen-don-pedro-maipu)." }
    const current = ctx.business.storeSlug
    // Para que nadie acapare nombres cambiando la dirección una y otra vez: pocos cambios al mes. Las anteriores quedan reservadas para siempre (sus enlaces viejos no pueden llevar a otro negocio).
    if (current && current !== slug && !(await allowAttempt(`tienda-direccion:${ctx.businessId}`, 3, 30 * 86_400_000))) {
      return { ok: false, message: "Ya cambiaste la dirección de tu tienda varias veces este mes. Escríbenos si necesitas otra." }
    }
    const old = current && current !== slug ? [...ctx.business.storeOldSlugs.filter((s) => s !== current && s !== slug), current] : undefined
    const before = readStoreConfig(ctx.business.storeConfig)
    if (config) {
      if (!config.pickup && !config.delivery) return { ok: false, message: "Deja al menos una forma de entrega: retiro o despacho." }
      if (new Set(config.zones.map((z) => z.id)).size !== config.zones.length) return { ok: false, message: "Hay zonas repetidas. Recarga la página." }
      // Solo fotos que subió este negocio, y solo productos y personas suyas.
      if (config.banner && config.banner !== before.banner && !isOwnBanner(config.banner, ctx.businessId)) return { ok: false, message: "Sube la foto de portada de nuevo." }
      const [mine, team] = await Promise.all([
        config.featured.length ? db.product.findMany({ where: { businessId: ctx.businessId, id: { in: config.featured } }, select: { id: true } }) : [],
        config.bookingStaff.length ? db.businessMember.findMany({ where: { businessId: ctx.businessId, userId: { in: config.bookingStaff } }, select: { userId: true } }) : [],
      ])
      config.featured = [...new Set(config.featured)].filter((id) => mine.some((p) => p.id === id))
      config.bookingStaff = [...new Set(config.bookingStaff)].filter((id) => team.some((m) => m.userId === id))
    }
    await db.business.update({
      where: { id: ctx.businessId },
      data: { ...(config ? { storeConfig: config } : {}), storeEnabled: enabled, storeSlug: slug, storeWhatsapp: whatsapp, storeTitle: title ?? null, storeMessage: message ?? null, ...(old ? { storeOldSlugs: old } : {}) },
    })
    if (config && before.banner && before.banner !== config.banner && isOwnBanner(before.banner, ctx.businessId)) await deletePhoto(before.banner)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  revalidatePath(`/tienda/${slug}`)
  return { ok: true, message: enabled ? "Tienda publicada" : "Tienda guardada (no está visible)" }
}

/** Sube la foto de portada (ya achicada en el celular). Se ve en la tienda recién al guardar los cambios. */
export async function uploadStoreBanner(dataUrl: string): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireBusiness()
  if (!photosConfigured()) return { ok: false, message: "Las fotos todavía no están activadas. Escríbenos y las activamos." }
  const img = parseImageDataUrl(dataUrl, 1536 * 1024)
  if ("error" in img) return { ok: false, message: img.error! }
  try {
    assertCan(ctx, "settings:manage")
    if (!canUseFeature(ctx.business.plan, "store")) return { ok: false, message: PRO_ONLY }
    if (!(await allowAttempt(`foto-tienda:${ctx.businessId}`, 30, 60 * 60_000))) return { ok: false, message: "Subiste muchas fotos seguidas. Espera un rato e intenta de nuevo." }
    const blob = await put(`tienda/${ctx.businessId}/${randomUUID()}.${img.type === "image/png" ? "png" : img.type === "image/jpeg" ? "jpg" : "webp"}`, img.data, { access: "public", contentType: img.type, cacheControlMaxAge: 60 * 60 * 24 * 365 })
    return { ok: true, data: { url: blob.url } }
  } catch (error) {
    return toActionError(error)
  }
}

/**
 * Pedido desde la tienda pública (sin cuenta). Los precios se toman del sistema, nunca del navegador.
 * Devuelve el texto para mandarlo por WhatsApp al negocio.
 */
export type WebOrderResult = {
  code: string
  whatsapp: string
  subtotal: number
  promos: { name: string; amount: number }[]
  coupon: { code: string; amount: number } | null
  total: number
  /** Mesa reconocida (pedido desde la carta QR), o null. */
  table: string | null
  items: { name: string; quantity: number; unitPrice: number; unit?: string }[]
  /** Despacho: a dónde y cuánto cuesta (null: se conversa con el negocio). */
  delivery: { address: string; zone: string | null; fee: number } | null
  /** Para el enlace de seguimiento (/pedido/<track>). */
  track: string
  /** El negocio cobra este pedido online al hacerlo: se va a pagar (y el aviso al negocio llega al pagarse). */
  payNow: boolean
}

/** Lo que cambió entre lo que veía el cliente y lo que vale ahora (promociones que terminaron o empezaron). */
export type WebOrderQuote = {
  changed: true
  subtotal: number
  promos: { name: string; amount: number }[]
  coupon: { code: string; amount: number } | null
  fee: number
  total: number
}

export async function createWebOrder(input: WebOrderInput): Promise<ActionResult<WebOrderResult | WebOrderQuote>> {
  const parsed = webOrderSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { slug, customerName, customerPhone, customerEmail, note, address, zoneId, items, website, couponCode, expectedTotal } = parsed.data
  // Los robots llenan el campo oculto: no se guarda nada.
  if (website) return { ok: false, message: "No se pudo enviar el pedido." }
  try {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip"
    if (!(await allowAttempt(`pedido-web:${ip}`, 8, 60 * 60_000)) || !(await allowAttempt(`pedido-web-tienda:${slug}`, 120, 60 * 60_000))) {
      return { ok: false, message: "Se enviaron muchos pedidos seguidos. Espera un rato o escríbele directo al negocio." }
    }
    const business = await db.business.findUnique({
      where: { storeSlug: slug },
      select: { id: true, storeEnabled: true, storeWhatsapp: true, storeConfig: true, plan: true, planExpiresAt: true, currency: true, timezone: true },
    })
    if (!business || !business.storeEnabled || !business.storeWhatsapp || !canUseFeature(effectivePlan(business), "store")) {
      return { ok: false, message: "Esta tienda no está recibiendo pedidos." }
    }
    // Pedido desde la carta QR de una mesa: solo si es una mesa del local; se sirve en la mesa (sin despacho).
    const table = parsed.data.table && (await storeTables(business.id)).includes(parsed.data.table) ? parsed.data.table : null
    const delivery = table ? false : parsed.data.delivery
    // Las reglas del negocio: cómo entrega, a qué zonas y si recibe pedidos con el local cerrado.
    const config = readStoreConfig(business.storeConfig)
    const problem = deliveryProblem(config, { delivery, zoneId, table: Boolean(table) })
    if (problem) return { ok: false, message: problem }
    if (delivery && (address ?? note ?? "").length < 5) return { ok: false, message: "Escribe la dirección para el despacho." }
    const zone = delivery ? (config.zones.find((z) => z.id === zoneId) ?? null) : null
    const opening = storeOpen(config.hours, new Date(), business.timezone)
    if (!table && opening && !opening.open && !config.ordersWhenClosed) return { ok: false, message: `Ahora no se reciben pedidos. ${opening.label}.` }
    const ids = [...new Set(items.map((i) => i.productId))]
    // El mismo producto puede ir en varias líneas, cada una con agregados distintos.
    if (new Set(items.map((i) => cartKey(i.productId, [...(i.addons ?? [])].sort()))).size !== items.length) return { ok: false, message: "Hay productos repetidos en el pedido." }
    const products = await db.product.findMany({
      where: { businessId: business.id, id: { in: ids }, active: true, isService: false, price: { gt: 0 } },
      select: { id: true, name: true, price: true, saleUnit: true, stock: true, trackStock: true, comboItems: COMBO_STOCK, addons: true },
    })
    const byId = new Map(products.map((p) => [p.id, p]))
    if (items.some((i) => !byId.has(i.productId))) return { ok: false, message: "Un producto ya no está disponible. Recarga la página." }
    // Los agregados se revisan contra lo guardado en el producto, y su precio sale de ahí (no del navegador).
    const lines = []
    for (const i of items) {
      const product = byId.get(i.productId)!
      const choice = pickAddons(readAddons(product.addons), i.addons ?? [])
      if ("error" in choice) return { ok: false, message: `${product.name}: ${choice.error}` }
      lines.push({ product, quantity: i.quantity, choice })
    }
    const odd = lines.find((l) => !validQuantity(l.quantity, l.product!.saleUnit))
    if (odd) return { ok: false, message: `Revisa la cantidad de ${odd.product!.name}.` }
    // El stock se cuenta por producto, aunque vaya en varias líneas con distintos agregados.
    const wanted = new Map<string, number>()
    for (const l of lines) wanted.set(l.product.id, (wanted.get(l.product.id) ?? 0) + l.quantity)
    const short = lines.find((l) => (availableStock(l.product) ?? Infinity) < wanted.get(l.product.id)!)
    if (short) {
      return { ok: false, message: `De ${short.product!.name} quedan ${availableStock(short.product!)}. Ajusta la cantidad.` }
    }
    const orderItems = lines.map((l) => ({ productId: l.product.id, name: withAddons(l.product.name, l.choice.label).slice(0, 120), quantity: l.quantity, unitPrice: l.product.price + l.choice.extra, unit: l.product.saleUnit }))
    const subtotal = orderItems.reduce((s, i) => s + lineTotal(i.quantity, i.unitPrice), 0)
    if (subtotal > MAX_TOTAL) return { ok: false, message: "El pedido es demasiado grande." }
    // Promociones de la tienda y cupón: siempre se calculan aquí, nunca se confía en lo que manda el navegador.
    const plan = effectivePlan(business)
    const promo = await promotionsFor({ businessId: business.id, timezone: business.timezone, business: { plan } }, orderItems, "online")
    const minimum = table ? 0 : minimumFor(config, zone)
    if (subtotal - promo.discount < minimum) {
      return { ok: false, message: `La compra mínima${zone ? ` para ${zone.name}` : ""} es de ${formatMoney(minimum, business.currency)}.` }
    }
    let coupon: { id: string; code: string; amount: number; maxUses: number | null } | null = null
    if (couponCode && canUseFeature(plan, "promos")) {
      const found = await findCoupon(business.id, couponCode)
      if ("error" in found) return { ok: false, message: found.error }
      const base = subtotal - promo.discount
      if (base < found.coupon.minTotal) return { ok: false, message: `El cupón ${found.coupon.code} es para compras desde ${formatMoney(found.coupon.minTotal, business.currency)}.` }
      coupon = { id: found.coupon.id, code: found.coupon.code, amount: couponAmount(found.coupon, base), maxUses: found.coupon.maxUses }
    }
    const goods = subtotal - promo.discount - (coupon?.amount ?? 0)
    const fee = zone ? zoneFee(zone, goods) : 0
    const total = goods + fee
    // Si una promoción terminó (o empezó) mientras el cliente miraba, no se crea el pedido: se le muestra
    // el total real y él decide si lo envía igual.
    if (expectedTotal !== undefined && expectedTotal !== total) {
      return {
        ok: true,
        data: { changed: true, subtotal, promos: promo.applied.map((a) => ({ name: a.name, amount: a.amount })), coupon: coupon ? { code: coupon.code, amount: coupon.amount } : null, fee, total },
      }
    }
    // Lo fija el negocio: todo pagado online, solo los despachos, o al retirar o recibir.
    const paymentRequired = mustPayOnline(await storePayRule(business.id), { delivery, table })
    const order = await db.$transaction(async (tx) => {
      // El cupón se cuenta como usado solo si quedan usos (si dos lo usan a la vez, no se pasa del límite).
      if (coupon) {
        const used = await tx.storeCoupon.updateMany({
          where: { id: coupon.id, ...(coupon.maxUses !== null ? { uses: { lt: coupon.maxUses } } : {}) },
          data: { uses: { increment: 1 } },
        })
        if (used.count !== 1) throw new Error("COUPON_USED_UP")
      }
      return tx.webOrder.create({
        data: {
          businessId: business.id,
          customerName,
          customerPhone: customerPhone ?? null,
          customerEmail: customerEmail ?? null,
          delivery,
          table,
          note: note ?? null,
          address: delivery ? (address ?? null) : null,
          zoneName: zone?.name ?? null,
          deliveryFee: fee,
          items: orderItems,
          total,
          promoDiscount: promo.discount,
          promos: promo.applied,
          couponCode: coupon?.code ?? null,
          couponDiscount: coupon?.amount ?? 0,
          // Enlace de seguimiento: aleatorio, para que nadie pueda ver pedidos ajenos.
          trackToken: randomBytes(18).toString("base64url"),
          paymentRequired,
        },
        select: { id: true, trackToken: true },
      })
    })
    const count = orderItems.reduce((s, i) => s + (allowsDecimals(i.unit) ? 1 : i.quantity), 0)
    // Confirmación al cliente con su enlace de seguimiento (si se paga online, llega al pagarse).
    if (customerEmail && !paymentRequired) after(() => sendOrderConfirmation(order.id, false).catch((e) => console.error("[pedido] correo", e)))
    // Si hay que pagarlo online, el aviso al negocio llega cuando se paga (no por pedidos que nadie pagó).
    if (!paymentRequired) after(async () =>
      notifyPeople(business.id, await businessManagers(business.id), {
        title: table ? `🍽️ Pedido desde ${table}` : "🛒 Nuevo pedido web",
        body: `${customerName}: ${count} ${count === 1 ? "producto" : "productos"} · ${formatMoney(total, business.currency)}${delivery ? " · despacho" : ""}`,
        url: "/dashboard/pedidos",
        tag: `pedido-${order.id}`,
      }),
    )
    return {
      ok: true,
      message: "Pedido listo",
      data: {
        code: order.id.slice(-5).toUpperCase(),
        whatsapp: business.storeWhatsapp,
        subtotal,
        promos: promo.applied.map((a) => ({ name: a.name, amount: a.amount })),
        coupon: coupon ? { code: coupon.code, amount: coupon.amount } : null,
        total,
        table,
        items: orderItems.map(({ name, quantity, unitPrice, unit }) => ({ name, quantity, unitPrice, unit })),
        delivery: delivery ? { address: address ?? "", zone: zone?.name ?? null, fee } : null,
        track: order.trackToken,
        payNow: paymentRequired,
      },
    }
  } catch (error) {
    if (error instanceof Error && error.message === "COUPON_USED_UP") return { ok: false, message: "Ese cupón se acaba de agotar." }
    return toActionError(error)
  }
}

type OrderItem = { productId: string; name: string; quantity: number; unitPrice: number; unit?: string }

/** El despacho cobrado, como una línea más de la venta (no es un producto: no mueve stock). */
const deliveryLabel = (o: { zoneName: string | null }) => `Despacho${o.zoneName ? ` a ${o.zoneName}` : ""}`

async function loadOrder(businessId: string, id: string) {
  const order = await db.webOrder.findFirst({ where: { id, businessId, status: "NEW" } })
  return order ? { ...order, items: order.items as OrderItem[] } : null
}

/** Marca el pedido como atendido solo si sigue nuevo: si dos personas lo aceptan a la vez, se registra una vez. */
async function claim(tx: Pick<typeof db, "webOrder">, id: string, userId: string, data: { saleId?: string; comandaId?: string; status: "DONE" | "CANCELLED" }) {
  const r = await tx.webOrder.updateMany({ where: { id, status: "NEW" }, data: { ...data, handledById: userId, handledAt: new Date() } })
  if (r.count !== 1) throw new Error("ORDER_HANDLED")
  // Aceptado: para el cliente, el pedido pasa a "En preparación" (si todavía decía "Recibido").
  if (data.status === "DONE") {
    await tx.webOrder.updateMany({ where: { id, stage: "RECEIVED" }, data: { stage: "PREPARING", stageTimes: { PREPARING: new Date().toISOString() } } })
  }
}

/**
 * En qué va el pedido (lo ve el cliente en su enlace de seguimiento). Se puede avanzar o corregir,
 * pero no en un pedido descartado.
 */
export async function setWebOrderStage(id: string, stage: OrderStage): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success || !ORDER_STAGES.includes(stage)) return { ok: false, message: "Pedido no encontrado." }
  try {
    assertCan(ctx, "sales:create")
    if (!canUseFeature(ctx.business.plan, "store")) return { ok: false, message: PRO_ONLY }
    const order = await db.webOrder.findFirst({ where: { id, businessId: ctx.businessId }, select: { status: true, stageTimes: true } })
    if (!order) return { ok: false, message: "Pedido no encontrado." }
    if (order.status === "CANCELLED") return { ok: false, message: "Este pedido se descartó." }
    const times = { ...((order.stageTimes as Record<string, string> | null) ?? {}), [stage]: new Date().toISOString() }
    await db.webOrder.update({ where: { id }, data: { stage, stageTimes: times } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/pedidos")
  return { ok: true }
}

const HANDLED = "Este pedido ya lo atendió otra persona. Recarga la página."

/** Convierte el pedido en una venta (descuenta stock y suma a la caja). */
export async function acceptWebOrderAsSale(id: string, paymentMethod: z.input<typeof paymentMethodSchema>): Promise<ActionResult> {
  const ctx = await requireBusiness()
  let chargedSaleId = ""
  const pm = paymentMethodSchema.safeParse(paymentMethod)
  if (!idSchema.safeParse(id).success || !pm.success) return { ok: false, message: "Pedido no encontrado." }
  try {
    assertCan(ctx, "sales:create")
    if (!canUseFeature(ctx.business.plan, "store")) return { ok: false, message: PRO_ONLY }
    // El nombre lo escribió alguien sin cuenta: no se fía a su nombre (podría coincidir con otro cliente).
    if (pm.data === "FIADO") return { ok: false, message: "Un pedido web no se puede fiar. Si es un cliente tuyo, regístralo como venta fiada eligiéndolo." }
    const order = await loadOrder(ctx.businessId, id)
    if (!order) return { ok: false, message: HANDLED }
    const lines = await buildLines(
      ctx,
      [
        ...order.items.map((i) => ({ productId: i.productId as string | undefined, description: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
        ...(order.deliveryFee ? [{ productId: undefined, description: deliveryLabel(order), quantity: 1, unitPrice: order.deliveryFee }] : []),
      ],
    )
    if (!lines) return { ok: false, message: "Un producto del pedido ya no existe. Regístralo como venta a mano." }
    await db.$transaction(async (tx) => {
      // Solo se junta con un cliente que ya tienes si coincide el teléfono; si no, queda como cliente nuevo.
      // Nunca se cambian los datos de un cliente existente con lo que escribió alguien sin cuenta.
      const customerId = await webCustomer(tx, ctx.businessId, order.customerName, order.customerPhone)
      const sale = await tx.sale.create({
        data: {
          businessId: ctx.businessId,
          total: order.total,
          promoDiscount: order.promoDiscount + order.couponDiscount,
          paymentMethod: pm.data,
          note: `Pedido web${order.delivery ? " (despacho)" : ""}`,
          customerId,
          createdById: ctx.user.id,
          items: { create: lines.map(lineData) },
        },
      })
      await applyStock(tx, ctx, sale.id, lines, "Pedido web")
      await earnLoyalty(tx, ctx, sale.id, customerId, order.total - order.deliveryFee)
      // Qué promociones y cupón tuvo el pedido, para los reportes.
      const promos = Array.isArray(order.promos) ? (order.promos as { promotionId: string; name: string; amount: number }[]) : []
      await linkPromotions(tx, sale.id, [
        ...promos,
        ...(order.couponCode && order.couponDiscount ? [{ promotionId: "", name: `Cupón ${order.couponCode}`, amount: order.couponDiscount }] : []),
      ])
      await claim(tx, id, ctx.user.id, { saleId: sale.id, status: "DONE" })
      chargedSaleId = sale.id
    })
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_HANDLED") return { ok: false, message: HANDLED }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  if (chargedSaleId) notifyIntegrations(ctx.businessId, "orden.creada", ID.sale(chargedSaleId))
  return { ok: true, message: "Pedido registrado como venta" }
}

/** Restaurantes: abre el pedido como comanda (para mandarlo a la cocina y cobrarlo después). */
export async function acceptWebOrderAsComanda(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Pedido no encontrado." }
  try {
    assertCan(ctx, "sales:create")
    if (!isFoodBusiness(ctx.business.type) || !canUseFeature(ctx.business.plan, "comandas")) {
      return { ok: false, message: "Las comandas son para negocios de comida con plan Pro." }
    }
    const order = await loadOrder(ctx.businessId, id)
    if (!order) return { ok: false, message: HANDLED }
    if (order.items.some((i) => !Number.isInteger(i.quantity))) return { ok: false, message: "Este pedido lleva productos por peso: regístralo como venta." }
    const note = order.table ? "Pedido desde la carta" : order.delivery ? "Despacho" : "Para retirar"
    const lines = [
      ...order.items,
      ...(order.deliveryFee ? [{ productId: null, name: deliveryLabel(order), quantity: 1, unitPrice: order.deliveryFee }] : []),
    ].map((i) => ({
      id: randomUUID(),
      productId: i.productId,
      description: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      note,
    }))
    await db.$transaction(async (tx) => {
      // Desde la carta de una mesa: se suma a la comanda abierta de esa mesa, o se abre una con su nombre.
      const open = order.table
        ? await tx.comanda.findFirst({ where: { businessId: ctx.businessId, status: "OPEN", label: order.table }, select: { id: true } })
        : null
      const comanda =
        open ??
        (await tx.comanda.create({
          data: { businessId: ctx.businessId, label: (order.table ?? `Web: ${order.customerName}`).slice(0, 40), createdById: ctx.user.id },
          select: { id: true },
        }))
      await tx.comandaItem.createMany({ data: lines.map((l) => ({ ...l, comandaId: comanda.id })) })
      await claim(tx, id, ctx.user.id, { comandaId: comanda.id, status: "DONE" })
    })
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_HANDLED") return { ok: false, message: HANDLED }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Pedido abierto como comanda" }
}

export async function cancelWebOrder(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Pedido no encontrado." }
  try {
    assertCan(ctx, "sales:create")
    const order = await loadOrder(ctx.businessId, id)
    if (!order) return { ok: false, message: HANDLED }
    await db.$transaction(async (tx) => {
      await claim(tx, id, ctx.user.id, { status: "CANCELLED" })
      // El pedido no se concretó: el cupón vuelve a quedar disponible (así nadie lo agota con pedidos falsos).
      if (order.couponCode && order.couponDiscount) {
        await tx.storeCoupon.updateMany({ where: { businessId: ctx.businessId, code: order.couponCode, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } })
      }
    })
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_HANDLED") return { ok: false, message: HANDLED }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Pedido descartado" }
}

/**
 * Elimina pedidos web que no se concretaron: nuevos (de prueba o de alguien que solo estaba mirando) o ya descartados.
 * Los que se vendieron o se pasaron a comanda no se pueden eliminar. Si un pedido nuevo usaba un cupón, el uso se devuelve.
 */
export async function deleteWebOrders(ids: string[]): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((id) => idSchema.safeParse(id).success)) {
    return { ok: false, message: "Pedido no encontrado." }
  }
  try {
    // Borrar es más que descartar: solo quien puede eliminar ventas (dueño y administradores).
    assertCan(ctx, "sales:delete")
    const count = await db.$transaction(async (tx) => {
      const orders = await tx.webOrder.findMany({
        where: { id: { in: ids }, businessId: ctx.businessId, status: { in: ["NEW", "CANCELLED"] } },
        select: { id: true, status: true, couponCode: true, couponDiscount: true },
      })
      let deleted = 0
      for (const o of orders) {
        // Se borra solo si sigue igual que al leerlo; el cupón se devuelve solo si de verdad se borró un pedido nuevo
        // (un descartado ya lo había devuelto). Así, dos personas borrando a la vez no lo devuelven dos veces.
        const { count } = await tx.webOrder.deleteMany({ where: { id: o.id, businessId: ctx.businessId, status: o.status } })
        if (!count) continue
        deleted++
        if (o.status === "NEW" && o.couponCode && o.couponDiscount) {
          await tx.storeCoupon.updateMany({ where: { businessId: ctx.businessId, code: o.couponCode, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } })
        }
      }
      return deleted
    })
    if (!count) return { ok: false, message: "Ese pedido ya se atendió o se eliminó. Recarga la página." }
    revalidatePath("/dashboard", "layout")
    return { ok: true, message: count === 1 ? "Pedido eliminado" : `${count} pedidos eliminados` }
  } catch (error) {
    return toActionError(error)
  }
}

/** Revisa un cupón en la tienda pública (para mostrar el descuento antes de enviar; al enviar se vuelve a revisar). */
export async function previewCoupon(slug: string, code: string): Promise<ActionResult<{ code: string; percent: number | null; amount: number | null; minTotal: number }>> {
  if (typeof slug !== "string" || typeof code !== "string" || slug.length > 40 || code.length > 30) return { ok: false, message: "Cupón no válido." }
  try {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip"
    // Límite para que nadie pruebe códigos al azar hasta adivinar uno.
    if (!(await allowAttempt(`cupon:${ip}`, 20, 60 * 60_000))) return { ok: false, message: "Probaste muchos cupones seguidos. Espera un rato." }
    const business = await db.business.findUnique({ where: { storeSlug: slug.toLowerCase() }, select: { id: true, storeEnabled: true, plan: true, planExpiresAt: true } })
    if (!business?.storeEnabled || !canUseFeature(effectivePlan(business), "promos")) return { ok: false, message: "Esta tienda no tiene cupones." }
    const found = await findCoupon(business.id, code)
    if ("error" in found) return { ok: false, message: found.error }
    const c = found.coupon
    return { ok: true, data: { code: c.code, percent: c.percent, amount: c.amount, minTotal: c.minTotal } }
  } catch (error) {
    return toActionError(error)
  }
}

/**
 * "Tus pedidos" de la tienda se guardan en el teléfono del cliente. Esto dice cuáles siguen existiendo en esa tienda,
 * para no mostrar pedidos que el negocio ya eliminó. Solo responde por los enlaces que el mismo cliente tiene.
 */
export async function existingStoreOrders(slug: string, tracks: string[]): Promise<string[]> {
  if (typeof slug !== "string" || slug.length > 40 || !Array.isArray(tracks)) return []
  const list = tracks.filter((t): t is string => typeof t === "string" && t.length > 0 && t.length <= 100).slice(0, 5)
  if (!list.length) return []
  try {
    const found = await db.webOrder.findMany({
      where: { trackToken: { in: list }, business: { storeSlug: slug.toLowerCase() } },
      select: { trackToken: true },
    })
    return found.map((o) => o.trackToken)
  } catch {
    // Si no se pudo revisar, se dejan como estaban.
    return list
  }
}
