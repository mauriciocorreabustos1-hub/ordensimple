import "server-only"
import { flattenItems, type RecipeLike } from "@/lib/recipes"
import type { Tx } from "@/server/sale-core"

/** Las recetas y los materiales del negocio, para calcular recetas que llevan otras recetas. */
export async function getRecipeBook(tx: Pick<Tx, "recipe" | "recipeMaterial">, businessId: string) {
  const recipes = await tx.recipe.findMany({
    where: { businessId },
    select: { id: true, name: true, yieldUnits: true, batchQty: true, batchUnit: true, items: { select: { materialId: true, subRecipeId: true, quantity: true, unit: true } } },
  })
  const materials = await tx.recipeMaterial.findMany({ where: { businessId }, select: { id: true, unit: true, packQty: true, packPrice: true, stock: true } })
  const byId = new Map<string, RecipeLike & { name: string }>(recipes.map((r) => [r.id, r]))
  const materialById = new Map(materials.map((m) => [m.id, m]))
  return {
    recipes: byId,
    materials: materialById,
    /** Todo lo que lleva la receta, hasta los materiales (también los de las recetas que usa). */
    ingredients: (recipeId: string) => {
      const recipe = byId.get(recipeId)
      return recipe ? flattenItems(recipe.items, materialById, byId, [recipeId]) : []
    },
  }
}
