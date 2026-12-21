"use client"

import * as React from "react"
import { STORE_FONT_FAMILY } from "@/components/store/store-fonts"
import { StoreView } from "@/components/store/store-view"
import { storeConfigSchema, storeCss, storeVars, type StoreConfig } from "@/lib/store-config"
import type { StoreData } from "@/server/store-page"

/** Lo que va dentro del marco del editor: la tienda con los cambios que manda el editor mientras se escribe. */
export function StorePreviewFrame({ data, config: saved }: { data: StoreData; config: StoreConfig }) {
  const [draft, setDraft] = React.useState({ config: saved, title: data.business.title, message: data.business.message })
  React.useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.type !== "vista-tienda") return
      // Mientras se escribe puede haber algo a medias (una zona sin nombre): se muestra igual, salvo lo que rompería la página.
      const color = storeConfigSchema.shape.color.safeParse(e.data.config?.color)
      setDraft((d) => ({ config: { ...d.config, ...e.data.config, color: color.success ? color.data : d.config.color }, title: e.data.title ?? null, message: e.data.message ?? null }))
    }
    window.addEventListener("message", onMessage)
    window.parent?.postMessage({ type: "vista-lista" }, window.location.origin)
    return () => window.removeEventListener("message", onMessage)
  }, [])
  // Los enlaces no sacan de la vista previa.
  const stop = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest?.("a")
    if (link && !link.getAttribute("href")?.startsWith("#")) e.preventDefault()
  }
  return (
    <div onClickCapture={stop}>
      <style>{storeCss(storeVars(draft.config, STORE_FONT_FAMILY[draft.config.font] ?? STORE_FONT_FAMILY.moderna))}</style>
      <StoreView key={draft.config.home} data={{ ...data, business: { ...data.business, title: draft.title, message: draft.message } }} config={draft.config} preview />
    </div>
  )
}
