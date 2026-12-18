import type { Metadata } from "next"
import { AdminView } from "@/components/admin/admin-view"
import { SellersAdmin } from "@/components/admin/sellers-admin"
import { getAppUrl } from "@/lib/app-url"
import { requireAdmin } from "@/server/admin"
import { getSellersAdmin } from "@/server/queries/sellers"

export const metadata: Metadata = { title: "Vendedores" }

export default async function SellersPage() {
  await requireAdmin()
  const sellersData = await getSellersAdmin()
  return (
    <AdminView id="vendedores">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Cada vendedor entra con su cuenta de OrdenSimple (el mismo correo) a ordensimple.cl/vendedor, donde ve su enlace, sus clientes y lo que ha ganado.
          El cliente queda ligado al vendedor si se registra con su enlace o escribe su código en Tu plan antes de pagar.
        </p>
        <SellersAdmin program={sellersData.program} sellers={sellersData.sellers} baseUrl={getAppUrl()} />
      </div>
    </AdminView>
  )
}
