import { Barlow_Condensed, Marcellus, Nunito, Source_Serif_4 } from "next/font/google"
import type { StoreFont } from "@/lib/store-config"

// Letras para los títulos de la tienda. No se descargan por adelantado: el navegador baja solo la que eligió el negocio.
const serif = Source_Serif_4({ subsets: ["latin"], weight: ["600"], preload: false })
const round = Nunito({ subsets: ["latin"], weight: ["800"], preload: false })
const sign = Barlow_Condensed({ subsets: ["latin"], weight: ["700"], preload: false })
const fine = Marcellus({ subsets: ["latin"], weight: ["400"], preload: false })

export const STORE_FONT_FAMILY: Record<StoreFont, string> = {
  moderna: "var(--font-bricolage), var(--font-geist-sans), sans-serif",
  clasica: serif.style.fontFamily,
  amable: round.style.fontFamily,
  letrero: sign.style.fontFamily,
  elegante: fine.style.fontFamily,
}
