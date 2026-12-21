import "server-only"
import { db } from "@/lib/db"

/** La categoría donde van las compras a proveedores (costo de lo vendido). Null si el negocio la borró. */
export async function purchaseCategory(businessId: string) {
  const category = await db.expenseCategory.findFirst({
    where: { businessId, isVariable: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  })
  return category?.id ?? null
}

/** El proveedor con ese nombre (sin distinguir mayúsculas), o uno nuevo. */
export async function resolveSupplier(businessId: string, name: string) {
  const existing = await db.supplier.findFirst({ where: { businessId, name: { equals: name, mode: "insensitive" } }, select: { id: true } })
  return existing?.id ?? (await db.supplier.create({ data: { businessId, name }, select: { id: true } })).id
}
