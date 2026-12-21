import type { Metadata } from "next"
import { StorePreviewFrame } from "@/components/store/store-preview-frame"
import { StoreTheme } from "@/components/store/store-theme"
import { readStoreConfig } from "@/lib/store-config"
import { requireBusiness } from "@/server/session"
import { getStoreData } from "@/server/store-page"

export const metadata: Metadata = { title: "Vista previa de tu tienda", robots: { index: false, follow: false } }

/** Solo para el marco del editor (Tienda online en el panel): la tienda del negocio de quien tiene la sesión abierta. */
export default async function StorePreviewPage() {
  const ctx = await requireBusiness()
  const config = readStoreConfig(ctx.business.storeConfig)
  const data = await getStoreData({ ...ctx.business, config })
  return (
    <>
      <StoreTheme config={config} />
      <StorePreviewFrame data={data} config={config} />
    </>
  )
}
