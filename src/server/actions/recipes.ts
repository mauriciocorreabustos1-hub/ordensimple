"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { zonedTimeToUtc } from "@/lib/dates"
import { PLANS, productLimit } from "@/lib/plans"
import { batchShare, convert, formatQuantity, isRecipeUnit, recipeTotals, recipeUses, UNIT_LABEL } from "@/lib/recipes"
import { isPurchaseCategory } from "@/lib/income-statement"
import { dateKeyToInstant } from "@/lib/dates"
import {
  idSchema,
  materialPurchaseSchema,
  recipeMaterialSchema,
  recipeSchema,
  type MaterialPurchaseInput,
  type RecipeInput,
  type RecipeMaterialInput,
} from "@/lib/validations"
import { getRecipeBook } from "@/server/recipe-book"
import type { Tx } from "@/server/sale-core"
import { recordPriceChange } from "@/server/price-history"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

// Recetas y sus materiales. Gratis en todos los planes.

const MAX_MATERIALS = 500
const MAX_RECIPES = 300

function revalidate() {
  revalidatePath("/dashboard/recetas")
}

const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"

export async function saveRecipeMaterial(id: string | null, input: RecipeMaterialInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireBusiness()
  const parsed = recipeMaterialSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (id && !idSchema.safeParse(id).success) return { ok: false, message: "Material no encontrado." }
  const { expiresAt, ...rest } = parsed.data
  // El vencimiento se guarda al mediodía del día elegido (en la zona del negocio), igual que en los productos.
  const [y, m, d] = (expiresAt ?? "").split("-").map(Number)
  const data = { ...rest, stock: rest.stock ?? null, expiresAt: expiresAt ? zonedTimeToUtc(y, m, d, ctx.timezone, 12) : null }
  try {
    assertCan(ctx, "products:manage")
    if (id) {
      const { count } = await db.recipeMaterial.updateMany({ where: { id, businessId: ctx.businessId }, data })
      if (!count) return { ok: false, message: "Material no encontrado." }
      revalidate()
      revalidatePath("/dashboard/inventario")
      return { ok: true, message: "Material guardado", data: { id } }
    }
    if ((await db.recipeMaterial.count({ where: { businessId: ctx.businessId } })) >= MAX_MATERIALS) {
      return { ok: false, message: `Puedes tener hasta ${MAX_MATERIALS} materiales.` }
    }
    const created = await db.recipeMaterial.create({ data: { ...data, businessId: ctx.businessId }, select: { id: true } })
    revalidate()
    revalidatePath("/dashboard/inventario")
    return { ok: true, message: "Material agregado", data: { id: created.id } }
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, message: "Ya tienes un material con ese nombre." }
    return toActionError(error)
  }
}

export async function deleteRecipeMaterial(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Material no encontrado." }
  try {
    assertCan(ctx, "products:manage")
    // Se quita también de las recetas que lo usaban.
    const { count } = await db.recipeMaterial.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!count) return { ok: false, message: "Material no encontrado." }
  } catch (error) {
    return toActionError(error)
  }
  revalidate()
  return { ok: true, message: "Material eliminado" }
}

export async function saveRecipe(id: string | null, input: RecipeInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireBusiness()
  const parsed = recipeSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (id && !idSchema.safeParse(id).success) return { ok: false, message: "Receta no encontrada." }
  const { items, batchQty, batchUnit, ...rest } = parsed.data
  const data = { ...rest, batchQty: batchQty && batchUnit ? batchQty : null, batchUnit: batchQty && batchUnit ? batchUnit : null }
  try {
    assertCan(ctx, "products:manage")
    // Los materiales tienen que ser de este negocio y la medida tiene que corresponder (gramos con kilos, etc.).
    // Una receta puede llevar otras, pero nunca a sí misma (ni a través de otra).
    const check = async (tx: Tx) => {
      const book = await getRecipeBook(tx, ctx.businessId)
      for (const i of items) {
        if (i.subRecipeId) {
          const sub = book.recipes.get(i.subRecipeId)
          if (!sub) return "Una de las recetas que usas ya no existe. Recarga la página."
          if (id && recipeUses(sub.id, id, book.recipes)) return `No puedes usar “${sub.name}”: esa receta ya lleva esta.`
          if (batchShare(sub, i.quantity, i.unit) === null) return `Para usar “${sub.name}” en esa medida, anota en ella cuánto pesa o mide todo lo que sale.`
          continue
        }
        const unit = book.materials.get(i.materialId!)?.unit
        if (!unit) return "Uno de los materiales ya no existe. Recarga la página."
        if (!isRecipeUnit(unit) || convert(1, i.unit, unit) === null) return "Revisa las medidas: un ingrediente está en una medida que no corresponde a su material."
      }
      // Si otra receta usa una parte de esta por peso o volumen, esa medida tiene que seguir.
      for (const r of id ? book.recipes.values() : []) {
        const broken = r.items.some((i) => i.subRecipeId === id && batchShare({ ...data, id: id!, items: [] }, i.quantity, i.unit) === null)
        if (broken) return `“${r.name}” usa una parte de esta receta por peso o medida: deja anotado cuánto pesa o mide todo.`
      }
      return null
    }

    let failure: string | null = null
    const result = await db.$transaction(async (tx) => {
      // De a una por negocio: dos recetas guardadas a la vez no pueden formar un círculo.
      await tx.$queryRaw`SELECT "id" FROM "business" WHERE "id" = ${ctx.businessId} FOR UPDATE`
      failure = await check(tx)
      if (failure) return null
      if (id) {
        const { count } = await tx.recipe.updateMany({ where: { id, businessId: ctx.businessId }, data })
        if (!count) return null
        await tx.recipeItem.deleteMany({ where: { recipeId: id } })
        await tx.recipeItem.createMany({ data: items.map((i) => ({ ...i, recipeId: id })) })
        return id
      }
      if ((await tx.recipe.count({ where: { businessId: ctx.businessId } })) >= MAX_RECIPES) return "limit"
      const created = await tx.recipe.create({ data: { ...data, businessId: ctx.businessId, items: { create: items } }, select: { id: true } })
      return created.id
    })
    if (result === null) return { ok: false, message: failure ?? "Receta no encontrada." }
    if (result === "limit") return { ok: false, message: `Puedes tener hasta ${MAX_RECIPES} recetas.` }
    revalidate()
    return { ok: true, message: "Receta guardada", data: { id: result } }
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, message: "Ya tienes una receta con ese nombre." }
    return toActionError(error)
  }
}

export async function deleteRecipe(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Receta no encontrada." }
  try {
    assertCan(ctx, "products:manage")
    const users = await db.recipe.findMany({ where: { businessId: ctx.businessId, items: { some: { subRecipeId: id } } }, select: { name: true }, take: 3 })
    if (users.length) return { ok: false, message: `No se puede eliminar: la usa ${users.map((u) => `“${u.name}”`).join(", ")}. Quítala de ahí primero.` }
    const { count } = await db.recipe.deleteMany({ where: { id, businessId: ctx.businessId } })
    if (!count) return { ok: false, message: "Receta no encontrada." }
  } catch (error) {
    return toActionError(error)
  }
  revalidate()
  return { ok: true, message: "Receta eliminada" }
}

/**
 * Pasa el precio de venta y el costo por unidad de la receta a un producto del catálogo (o crea uno nuevo con ellos).
 * Los montos se calculan de nuevo aquí con los datos guardados.
 */
export async function applyRecipeToProduct(recipeId: string, target: { productId: string } | { newName: string }): Promise<ActionResult> {
  const ctx = await requireBusiness()
  if (!idSchema.safeParse(recipeId).success) return { ok: false, message: "Receta no encontrada." }
  try {
    assertCan(ctx, "products:manage")
    const recipe = await db.recipe.findFirst({
      where: { id: recipeId, businessId: ctx.businessId },
    })
    if (!recipe) return { ok: false, message: "Receta no encontrada. Guárdala primero." }
    const totals = recipeTotals((await getRecipeBook(db, ctx.businessId)).ingredients(recipe.id), recipe.yieldUnits, recipe.overheadPct, recipe.profitPct)
    const price = Math.round(totals.unitPrice)
    const cost = Math.round(totals.unitCost)
    if (price <= 0) return { ok: false, message: "La receta todavía no tiene precio: revisa los ingredientes." }

    let productId: string
    let name: string
    if ("productId" in target) {
      const product = await db.product.findFirst({ where: { id: target.productId, businessId: ctx.businessId, isService: false }, select: { id: true, name: true, cost: true, price: true, _count: { select: { comboItems: true } } } })
      if (!product) return { ok: false, message: "Ese producto ya no existe." }
      if (product._count.comboItems) return { ok: false, message: "Ese producto es un combo: su costo lo dan los productos que trae." }
      await db.$transaction(async (tx) => {
        await tx.product.update({ where: { id: product.id }, data: { price, cost } })
        await recordPriceChange(tx, ctx.businessId, product, { price, cost }, "Receta", { detail: recipe.name, userId: ctx.user.id })
      })
      productId = product.id
      name = product.name
    } else {
      name = target.newName.trim().slice(0, 100)
      if (name.length < 2) return { ok: false, message: "Escribe el nombre del producto." }
      const limit = productLimit(ctx.business.plan, ctx.business.extraProducts)
      if (limit !== null && (await db.product.count({ where: { businessId: ctx.businessId } })) >= limit) {
        return { ok: false, message: `El plan ${PLANS[ctx.business.plan].name} permite hasta ${limit} productos. Con Pro tienes productos ilimitados.` }
      }
      // Lo que se elabora no parte con stock: se puede activar después en Productos.
      const created = await db.product.create({ data: { businessId: ctx.businessId, name, price, cost, trackStock: false }, select: { id: true } })
      productId = created.id
    }
    await db.recipe.update({ where: { id: recipe.id }, data: { productId } })
    revalidatePath("/dashboard", "layout")
    return { ok: true, message: `${name}: precio y costo actualizados` }
  } catch (error) {
    return toActionError(error)
  }
}

/**
 * Compra de un material: suma el stock, puede recalcular el precio del paquete con lo que se pagó y anota el gasto
 * (en la categoría de compras a proveedores, que va al costo de lo vendido), todo junto.
 */
export async function registerMaterialPurchase(materialId: string, input: MaterialPurchaseInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = materialPurchaseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (!idSchema.safeParse(materialId).success) return { ok: false, message: "Material no encontrado." }
  const d = parsed.data
  try {
    assertCan(ctx, "products:manage")
    if (d.addExpense) assertCan(ctx, "expenses:create")
    const material = await db.recipeMaterial.findFirst({ where: { id: materialId, businessId: ctx.businessId } })
    if (!material || !isRecipeUnit(material.unit)) return { ok: false, message: "Material no encontrado." }
    const qty = convert(d.quantity, d.unit, material.unit)
    if (qty === null || qty <= 0) return { ok: false, message: "Esa medida no corresponde a la del material." }
    const unitLabel = UNIT_LABEL[d.unit]

    await db.$transaction(async (tx) => {
      await tx.recipeMaterial.update({
        where: { id: material.id },
        data: {
          // Si no llevaba la cuenta del stock, empieza con lo comprado.
          stock: material.stock === null ? qty : { increment: qty },
          // Precio del paquete según lo pagado: (total ÷ lo comprado) × lo que trae el paquete.
          ...(d.updatePrice ? { packPrice: Math.max(1, Math.round((d.total / qty) * material.packQty)) } : {}),
        },
      })
      await tx.recipeMaterialMovement.create({
        data: { businessId: ctx.businessId, materialId: material.id, quantity: qty, reason: `Compra (${formatQuantity(d.quantity)} ${unitLabel})` },
      })
      if (d.addExpense) {
        const categories = await tx.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true } })
        const category = categories.find((c) => isPurchaseCategory(c.name))
        await tx.expense.create({
          data: {
            businessId: ctx.businessId,
            description: `Compra de ${material.name} (${formatQuantity(d.quantity)} ${unitLabel})`.slice(0, 120),
            amount: d.total,
            hasInvoice: Boolean(d.hasInvoice) && ctx.settings.chargesVat,
            date: dateKeyToInstant(d.date, ctx.timezone),
            categoryId: category?.id ?? null,
            createdById: ctx.user.id,
          },
        })
      }
    })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: d.addExpense ? "Compra registrada y gasto anotado" : "Compra registrada" }
}
