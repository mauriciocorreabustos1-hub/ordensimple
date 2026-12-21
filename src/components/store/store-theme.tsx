import { STORE_FONT_FAMILY } from "@/components/store/store-fonts"
import { storeCss, storeVars, type StoreConfig } from "@/lib/store-config"

/**
 * Los colores y la letra del negocio para toda la página. La tienda se ve siempre clara, sin importar el tema del teléfono:
 * así la marca se ve igual para todos.
 */
export function StoreTheme({ config }: { config: Pick<StoreConfig, "color" | "font"> }) {
  return (
    <>
      <style>{storeCss(storeVars(config, STORE_FONT_FAMILY[config.font]))}</style>
      <script dangerouslySetInnerHTML={{ __html: `document.documentElement.classList.remove("dark");document.documentElement.style.colorScheme="light"` }} />
    </>
  )
}
