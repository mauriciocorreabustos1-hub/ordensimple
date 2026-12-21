import type { Metadata } from "next"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { PageHeader } from "@/components/app/page-header"
import { BulkEditor } from "@/components/products/bulk-editor"
import { Button } from "@/components/ui/button"
import { db } from "@/lib/db"
import { requireBusiness, requirePermission } from "@/server/session"

export const metadata: Metadata = { title: "Editar varios productos" }

export default async function BulkEditPage() {
  const ctx = await requireBusiness()
  requirePermission(ctx, "products:manage")
  const products = await db.product.findMany({
    where: { businessId: ctx.businessId, isService: false },
    select: { id: true, name: true, cost: true, price: true, minStock: true, active: true, saleUnit: true, trackStock: true, category: { select: { name: true } }, _count: { select: { comboItems: true } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  })
  return (
    <div className="space-y-6">
      <PageHeader
        title="Editar varios productos"
        description="Cambia precios, costos y categorías de muchos productos juntos. Nada se guarda hasta que tocas Guardar cambios."
        actions={
          <Button variant="outline" asChild>
            <Link href="/dashboard/productos">
              <ChevronLeft />
              Volver a Productos
            </Link>
          </Button>
        }
      />
      <BulkEditor currency={ctx.currency} products={products.map(({ category, _count, ...p }) => ({ ...p, categoryName: category?.name ?? "", combo: _count.comboItems > 0 }))} />
    </div>
  )
}
