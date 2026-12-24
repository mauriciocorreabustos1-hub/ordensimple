"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { validQuantity } from "@/lib/units"
import { bulkProductsSchema, type BulkProductsInput } from "@/lib/validations"
import { refreshCombos } from "@/server/price-history"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(", ")} y ${list.length - 3} más` : list.join(", "))

/**
 * Guarda cambios de varios productos de una vez: todos o ninguno. `was` es lo que mostraba la pantalla: si alguien
 * cambió ese costo o precio mientras tanto, no se pisa y se avisa.
 */
export async function bulkUpdateProducts(input: BulkProductsInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = bulkProductsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const changes = new Map(parsed.data.map((c) => [c.id, c]))
  const ids = [...changes.keys()]
  let summary = ""
  try {
    assertCan(ctx, "products:manage")
    const problem = await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "product" WHERE "businessId" = ${ctx.businessId} AND "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`
        const current = await tx.product.findMany({
          where: { businessId: ctx.businessId, id: { in: ids }, isService: false },
          select: { id: true, name: true, cost: true, price: true, minStock: true, active: true, categoryId: true, saleUnit: true, wholesalePrice: true, _count: { select: { comboItems: true } } },
        })
        if (current.length !== ids.length) return "Uno de los productos ya no existe. Recarga la página."

        const stale = current.filter((p) => {
          const { was } = changes.get(p.id)!
          return p.cost !== was.cost || p.price !== was.price
        })
        if (stale.length) return `Alguien cambió ${names(stale.map((p) => p.name))} mientras editabas. Recarga la página para ver lo último.`

        const categoryNames = [...new Set(parsed.data.flatMap((c) => (c.categoryName ? [c.categoryName] : [])))]
        const categories = new Map<string, string>()
        for (const name of categoryNames) {
          const found =
            (await tx.category.findFirst({ where: { businessId: ctx.businessId, name: { equals: name, mode: "insensitive" } }, select: { id: true } })) ??
            (await tx.category.create({ data: { businessId: ctx.businessId, name }, select: { id: true } }))
          categories.set(name, found.id)
        }

        const next = current.map((p) => {
          const c = changes.get(p.id)!
          return {
            before: p,
            // El costo de un combo es la suma de lo que trae: no se escribe a mano.
            cost: p._count.comboItems ? p.cost : (c.cost ?? p.cost),
            price: c.price ?? p.price,
            minStock: c.minStock ?? p.minStock,
            active: c.active ?? p.active,
            categoryId: c.categoryName === undefined ? p.categoryId : c.categoryName ? categories.get(c.categoryName)! : null,
          }
        })
        const wholesale = next.filter((n) => n.before.wholesalePrice && n.before.wholesalePrice >= n.price)
        if (wholesale.length) return `El precio normal de ${names(wholesale.map((n) => n.before.name))} quedaría igual o más bajo que su precio por mayor. Cambia primero el precio por mayor.`
        const badMin = next.filter((n) => n.minStock > 0 && !validQuantity(n.minStock, n.before.saleUnit))
        if (badMin.length) return `Revisa el stock mínimo de ${names(badMin.map((n) => n.before.name))}.`

        await tx.$executeRaw`
          UPDATE "product" p SET "cost" = v.cost, "price" = v.price, "minStock" = v.min, "active" = v.active, "categoryId" = v.category, "updatedAt" = NOW() AT TIME ZONE 'UTC'
          FROM (VALUES ${Prisma.join(next.map((n) => Prisma.sql`(${n.before.id}::text, ${n.cost}::int, ${n.price}::int, ${n.minStock}::float8, ${n.active}::boolean, ${n.categoryId}::text)`))})
            AS v(id, cost, price, min, active, category)
          WHERE p."id" = v.id AND p."businessId" = ${ctx.businessId}`
        const priced = next.filter((n) => n.cost !== n.before.cost || n.price !== n.before.price)
        await tx.priceChange.createMany({
          data: priced.map((n) => ({
            businessId: ctx.businessId,
            productId: n.before.id,
            costBefore: n.before.cost,
            costAfter: n.cost,
            priceBefore: n.before.price,
            priceAfter: n.price,
            source: "Edición de varios",
            createdById: ctx.user.id,
          })),
        })
        summary = `Editó ${next.length === 1 ? next[0].before.name : `${next.length} productos a la vez (${names(next.map((n) => n.before.name))})`}${priced.length ? `, con cambios de precio o costo en ${priced.length}` : ""}`
        await refreshCombos(tx, ctx.businessId, next.filter((n) => n.cost !== n.before.cost).map((n) => n.before.id), ctx.user.id)
        return null
      },
      { timeout: 20_000 },
    )
    if (problem) return { ok: false, message: problem }
    await logActivity(ctx, "productos", summary)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: ids.length === 1 ? "1 producto actualizado" : `${ids.length} productos actualizados` }
}
