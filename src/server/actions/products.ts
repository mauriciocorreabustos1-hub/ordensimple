"use server"

import { randomUUID } from "node:crypto"
import { roundQuantity, validQuantity } from "@/lib/units"
import { revalidatePath } from "next/cache"
import { zonedTimeToUtc } from "@/lib/dates"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { changesText } from "@/lib/activity-areas"
import { formatMoney, formatNumber } from "@/lib/currency"
import { deletePhoto } from "@/server/product-photos"
import { PLANS, productLimit } from "@/lib/plans"
import { cleanCodes, codeVariants } from "@/lib/barcodes"
import { idSchema, productSchema, type ProductInput } from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness, type BusinessContext } from "@/server/session"
import { comboCost, recordPriceChange } from "@/server/price-history"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

/**
 * Revisa lo que trae un combo: productos de este negocio, con cantidades válidas, y sin combos dentro de combos.
 * Devuelve el costo sumado.
 */
async function checkCombo(ctx: BusinessContext, items: { productId: string; quantity: number }[], self?: string) {
  if (new Set(items.map((i) => i.productId)).size !== items.length) return { error: "Hay un producto repetido en el combo." }
  if (self && items.some((i) => i.productId === self)) return { error: "Un combo no puede incluirse a sí mismo." }
  if (self && (await db.comboItem.count({ where: { businessId: ctx.businessId, productId: self } }))) return { error: "Este producto ya es parte de otro combo, así que no puede ser un combo." }
  const products = await db.product.findMany({
    where: { businessId: ctx.businessId, isService: false, id: { in: items.map((i) => i.productId) } },
    select: { id: true, name: true, cost: true, saleUnit: true, _count: { select: { comboItems: true } } },
  })
  if (products.length !== items.length) return { error: "Uno de los productos del combo ya no existe. Recarga la página." }
  const byId = new Map(products.map((p) => [p.id, p]))
  for (const i of items) {
    const p = byId.get(i.productId)!
    if (p._count.comboItems) return { error: `“${p.name}” ya es un combo. Agrega los productos por separado.` }
    if (!validQuantity(i.quantity, p.saleUnit)) return { error: `Revisa la cantidad de “${p.name}” en el combo.` }
  }
  return { cost: comboCost(items.map((i) => ({ quantity: i.quantity, product: byId.get(i.productId)! }))) }
}

/** Deja listo el precio por mayor (0 o vacío: no tiene) o dice por qué no sirve. */
function wholesaleProblem(data: { price: number; wholesalePrice?: number | null; wholesaleMin?: number | null }) {
  if (data.wholesalePrice === undefined) {
    delete data.wholesaleMin
    return null
  }
  data.wholesalePrice = data.wholesalePrice || null
  data.wholesaleMin = data.wholesalePrice ? data.wholesaleMin || null : null
  return data.wholesalePrice && data.wholesalePrice >= data.price ? "El precio por mayor tiene que ser menor que el precio normal." : null
}

async function resolveCategory(ctx: BusinessContext, name: string | undefined) {
  if (!name) return null
  const category = await db.category.upsert({
    where: { businessId_name: { businessId: ctx.businessId, name } },
    create: { businessId: ctx.businessId, name },
    update: {},
  })
  return category.id
}

/**
 * Códigos del producto: el primero queda como principal (sku) y el resto como adicionales.
 * Devuelve un mensaje si alguno ya lo usa otro producto del negocio.
 */
async function prepareCodes(ctx: BusinessContext, codesInput: string[] | undefined, sku: string | undefined, productId?: string) {
  const codes = cleanCodes(codesInput ?? [sku])
  if (codes.length) {
    const notThis = productId ? { not: productId } : undefined
    // También el mismo código con o sin los ceros de adelante (EAN-13 y UPC-A del mismo producto).
    const lookFor = [...new Set(codes.flatMap(codeVariants))]
    const [bySku, byBarcode] = await Promise.all([
      db.product.findFirst({
        where: { businessId: ctx.businessId, id: notThis, sku: { in: lookFor, mode: "insensitive" } },
        select: { name: true, sku: true },
      }),
      db.productBarcode.findFirst({
        where: { businessId: ctx.businessId, productId: notThis, code: { in: lookFor, mode: "insensitive" } },
        select: { code: true, product: { select: { name: true } } },
      }),
    ])
    const taken = bySku ? { code: bySku.sku, name: bySku.name } : byBarcode ? { code: byBarcode.code, name: byBarcode.product.name } : null
    if (taken) return { error: `El código ${taken.code} ya está en el producto "${taken.name}".` }
  }
  return { sku: codes[0] ?? null, extra: codes.slice(1) }
}

function isUniqueSkuError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

/** "AAAA-MM-DD" → fecha (a mediodía en la zona del negocio); vacío = sin fecha. */
function expiryDate(key: string | undefined, timezone: string) {
  if (!key) return null
  const [y, m, d] = key.split("-").map(Number)
  return zonedTimeToUtc(y, m, d, timezone, 12)
}

export async function createProduct(input: ProductInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = productSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { categoryName, codes, variants = [], combo, applyToVariants: _all, ...data } = parsed.data
  // Un servicio no lleva stock ni vencimiento, y siempre tiene duración (para la Agenda y las reservas).
  if (data.isService) Object.assign(data, { trackStock: false, stock: 0, minStock: 0, expiresAt: "", durationMin: data.durationMin ?? 30, ...(data.addons ? { addons: [] } : {}) })
  else data.durationMin = null
  void _all
  const noun = data.isService ? "Servicio" : "Producto"
  // Por unidad, el stock va en enteros; por kilo o metro, hasta gramos o centímetros.
  if (data.saleUnit === "u" && (!Number.isInteger(data.stock) || !Number.isInteger(data.minStock))) {
    return { ok: false, message: "Este producto se vende por unidad: el stock va en números enteros.", fieldErrors: { stock: ["Usa números enteros"] } }
  }
  const badWholesale = wholesaleProblem(data)
  if (badWholesale) return { ok: false, message: badWholesale, fieldErrors: { wholesalePrice: [badWholesale] } }
  data.stock = roundQuantity(data.stock, data.saleUnit)
  data.minStock = roundQuantity(data.minStock, data.saleUnit)

  try {
    assertCan(ctx, "products:manage")

    // Variantes y combo no se mezclan, y un servicio no es ninguno de los dos.
    if (data.isService && (variants.length || combo?.length)) return { ok: false, message: "Un servicio no lleva variantes ni combos." }
    if (variants.length && combo?.length) return { ok: false, message: "Un combo no lleva variantes. Crea un combo por cada una." }
    if (new Set(variants.map((x) => x.name.toLowerCase())).size !== variants.length) return { ok: false, message: "Hay dos variantes con el mismo nombre." }
    if (variants.some((x) => x.stock > 0 && !validQuantity(x.stock, data.saleUnit))) return { ok: false, message: "Revisa el stock de las variantes." }
    if (combo?.length) {
      const checked = await checkCombo(ctx, combo)
      if ("error" in checked) return { ok: false, message: checked.error! }
      Object.assign(data, { cost: checked.cost, saleUnit: "u", trackStock: false, stock: 0, minStock: 0, expiresAt: "" })
    }

    const limit = productLimit(ctx.business.plan, ctx.business.extraProducts)
    if (limit !== null) {
      const count = await db.product.count({ where: { businessId: ctx.businessId } })
      if (count + Math.max(1, variants.length) > limit) {
        return {
          ok: false,
          message: `El plan ${PLANS[ctx.business.plan].name} permite hasta ${limit} productos. Con Pro tienes productos ilimitados.`,
        }
      }
    }

    // El código es de una sola variante: se agrega después en cada una.
    const prepared = await prepareCodes(ctx, variants.length ? [] : codes, variants.length ? undefined : data.sku)
    if ("error" in prepared) return { ok: false, message: prepared.error! }
    const categoryId = await resolveCategory(ctx, categoryName)
    const group = variants.length ? randomUUID() : null
    const rows = variants.length ? variants.map((x) => ({ name: `${data.name} · ${x.name}`.slice(0, 100), stock: data.trackStock ? x.stock : 0, variantName: x.name })) : [{ name: data.name, stock: data.stock, variantName: null }]
    await db.$transaction(async (tx) => {
      for (const row of rows) {
        const product = await tx.product.create({
          data: { ...data, ...row, variantGroup: group, sku: prepared.sku, expiresAt: expiryDate(data.expiresAt, ctx.timezone), categoryId, businessId: ctx.businessId },
        })
        if (prepared.extra.length) {
          await tx.productBarcode.createMany({
            data: prepared.extra.map((code) => ({ businessId: ctx.businessId, productId: product.id, code })),
          })
        }
        if (combo?.length) await tx.comboItem.createMany({ data: combo.map((c) => ({ ...c, businessId: ctx.businessId, comboId: product.id })) })
        if (data.trackStock && row.stock > 0) {
          await tx.inventoryMovement.create({
            data: {
              businessId: ctx.businessId,
              productId: product.id,
              type: "IN",
              quantity: row.stock,
              reason: "Stock inicial",
              createdById: ctx.user.id,
            },
          })
        }
      }
    })
  } catch (error) {
    if (isUniqueSkuError(error)) return { ok: false, message: "Ese código de barras ya está en otro producto." }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: variants.length > 1 ? `${variants.length} variantes creadas` : combo?.length ? "Combo creado" : `${noun} creado` }
}

export async function updateProduct(id: string, input: ProductInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  const parsed = productSchema.safeParse(input)
  if (!parsedId.success) return { ok: false, message: "Producto no encontrado." }
  if (!parsed.success) return validationError(parsed.error)
  const { categoryName, codes, variants: _variants, combo, applyToVariants, ...data } = parsed.data
  // Un servicio no lleva stock ni vencimiento, y siempre tiene duración (para la Agenda y las reservas).
  if (data.isService) Object.assign(data, { trackStock: false, stock: 0, minStock: 0, expiresAt: "", durationMin: data.durationMin ?? 30, ...(data.addons ? { addons: [] } : {}) })
  else data.durationMin = null
  void _variants
  const noun = data.isService ? "Servicio" : "Producto"
  // Por unidad, el stock va en enteros; por kilo o metro, hasta gramos o centímetros.
  if (data.saleUnit === "u" && (!Number.isInteger(data.stock) || !Number.isInteger(data.minStock))) {
    return { ok: false, message: "Este producto se vende por unidad: el stock va en números enteros.", fieldErrors: { stock: ["Usa números enteros"] } }
  }
  const badWholesale = wholesaleProblem(data)
  if (badWholesale) return { ok: false, message: badWholesale, fieldErrors: { wholesalePrice: [badWholesale] } }
  data.stock = roundQuantity(data.stock, data.saleUnit)
  data.minStock = roundQuantity(data.minStock, data.saleUnit)

  try {
    assertCan(ctx, "products:manage")
    const current = await db.product.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId } })
    if (!current) return { ok: false, message: "Producto no encontrado." }
    // Si la pantalla no mandó el combo, se conserva el que tenía (y su costo se vuelve a sumar).
    const existing = combo ?? (await db.comboItem.findMany({ where: { businessId: ctx.businessId, comboId: current.id }, select: { productId: true, quantity: true } }))
    if (existing.length) {
      const checked = await checkCombo(ctx, existing, current.id)
      if ("error" in checked) return { ok: false, message: checked.error! }
      Object.assign(data, { cost: checked.cost, saleUnit: "u", trackStock: false, stock: 0, minStock: 0, expiresAt: "" })
    }

    const prepared = await prepareCodes(ctx, codes, data.sku, current.id)
    if ("error" in prepared) return { ok: false, message: prepared.error! }
    const categoryId = await resolveCategory(ctx, categoryName)
    const lots = await db.productLot.count({ where: { productId: current.id, businessId: ctx.businessId, remaining: { gt: 0 } } })
    let variantsChanged = 0
    await db.$transaction(async (tx) => {
      variantsChanged = 0
      await tx.product.update({
        where: { id: current.id },
        // Con lotes, el próximo vencimiento lo dan ellos: no se cambia desde aquí.
        data: { ...data, sku: prepared.sku, expiresAt: lots ? undefined : expiryDate(data.expiresAt, ctx.timezone), categoryId },
      })
      const after = { cost: data.cost, price: data.price }
      await recordPriceChange(tx, ctx.businessId, current, after, "Edición", { userId: ctx.user.id })
      if (applyToVariants && current.variantGroup) {
        const others = await tx.product.findMany({ where: { businessId: ctx.businessId, variantGroup: current.variantGroup, id: { not: current.id } }, select: { id: true, cost: true, price: true, wholesalePrice: true, wholesaleMin: true } })
        const differs = (o: (typeof others)[number]) =>
          o.price !== data.price || o.cost !== data.cost || (data.wholesalePrice !== undefined && (o.wholesalePrice !== data.wholesalePrice || o.wholesaleMin !== data.wholesaleMin))
        variantsChanged = others.filter(differs).length
        await tx.product.updateMany({ where: { businessId: ctx.businessId, id: { in: others.map((o) => o.id) } }, data: { ...after, wholesalePrice: data.wholesalePrice, wholesaleMin: data.wholesaleMin } })
        for (const o of others) await recordPriceChange(tx, ctx.businessId, o, after, "Edición", { userId: ctx.user.id })
      }
      if (combo !== undefined) {
        await tx.comboItem.deleteMany({ where: { businessId: ctx.businessId, comboId: current.id } })
        if (combo.length) await tx.comboItem.createMany({ data: combo.map((c) => ({ ...c, businessId: ctx.businessId, comboId: current.id })) })
      }
      // Se reemplazan los códigos adicionales por la lista nueva (si no vino la lista, se dejan como están).
      if (codes !== undefined) await tx.productBarcode.deleteMany({ where: { productId: current.id } })
      if (codes !== undefined && prepared.extra.length) {
        await tx.productBarcode.createMany({
          data: prepared.extra.map((code) => ({ businessId: ctx.businessId, productId: current.id, code })),
        })
      }
      const diff = roundQuantity(data.stock - current.stock, data.saleUnit)
      if (data.trackStock && diff !== 0) {
        await tx.inventoryMovement.create({
          data: {
            businessId: ctx.businessId,
            productId: current.id,
            type: "ADJUSTMENT",
            quantity: diff,
            reason: "Ajuste manual",
            createdById: ctx.user.id,
          },
        })
      }
    })
    const orNone = (v: number | null | undefined, text: (n: number) => string) => (v ? text(v) : "ninguno")
    const changes = changesText([
      ["nombre", current.name, data.name],
      ["precio", formatMoney(current.price, ctx.currency), formatMoney(data.price, ctx.currency)],
      ["costo", formatMoney(current.cost, ctx.currency), formatMoney(data.cost, ctx.currency)],
      ...(data.wholesalePrice !== undefined
        ? ([
            ["precio por mayor", orNone(current.wholesalePrice, (n) => formatMoney(n, ctx.currency)), orNone(data.wholesalePrice, (n) => formatMoney(n, ctx.currency))],
            ["mínimo por mayor", orNone(current.wholesaleMin, formatNumber), orNone(data.wholesaleMin, formatNumber)],
          ] as [string, string, string][])
        : []),
      ...(data.trackStock ? [["stock", formatNumber(current.stock), formatNumber(data.stock)] as [string, string, string]] : []),
    ])
    const variantsText = variantsChanged ? `aplicó su precio (${formatMoney(data.price, ctx.currency)}) y costo (${formatMoney(data.cost, ctx.currency)}) a ${variantsChanged} ${variantsChanged === 1 ? "variante" : "variantes"}` : ""
    const summary = [changes, variantsText].filter(Boolean).join("; ")
    if (summary) await logActivity(ctx, "productos", `Editó ${current.name}: ${summary}`)
  } catch (error) {
    if (isUniqueSkuError(error)) return { ok: false, message: "Ese código de barras ya está en otro producto." }
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: `${noun} actualizado` }
}

export async function toggleProductActive(id: string, active: boolean): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Producto no encontrado." }

  try {
    assertCan(ctx, "products:manage")
    const product = await db.product.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId }, select: { name: true } })
    const { count } = await db.product.updateMany({
      where: { id: parsedId.data, businessId: ctx.businessId },
      data: { active: Boolean(active) },
    })
    if (!product || count === 0) return { ok: false, message: "Producto no encontrado." }
    await logActivity(ctx, "productos", `${active ? "Activó" : "Desactivó"} ${product.name}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: active ? "Producto activado" : "Producto desactivado" }
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Producto no encontrado." }

  try {
    assertCan(ctx, "products:manage")
    const inCombo = await db.comboItem.findFirst({ where: { businessId: ctx.businessId, productId: parsedId.data }, select: { combo: { select: { name: true } } } })
    if (inCombo) return { ok: false, message: `Este producto es parte del combo “${inCombo.combo.name}”. Quítalo del combo o desactívalo.` }
    // Las ventas antiguas conservan el nombre y precio; solo pierden el vínculo con el producto.
    const photo = await db.product.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId }, select: { name: true, imageUrl: true, gallery: true } })
    const { count } = await db.product.deleteMany({ where: { id: parsedId.data, businessId: ctx.businessId } })
    if (count === 0) return { ok: false, message: "Producto no encontrado." }
    await logActivity(ctx, "productos", `Eliminó ${photo?.name ?? "un producto"}`)
    // Su foto ya no se usa: se borra para no pagar por guardarla.
    for (const url of [photo?.imageUrl, ...(photo?.gallery ?? [])]) await deletePhoto(url)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Producto eliminado" }
}
