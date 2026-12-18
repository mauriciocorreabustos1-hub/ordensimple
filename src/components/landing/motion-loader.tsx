"use client"

import * as React from "react"
import dynamic from "next/dynamic"

const MotionDirector = dynamic(() => import("@/components/landing/motion-director").then((m) => m.MotionDirector), { ssr: false })

/**
 * Trae las animaciones (GSAP) cuando la página ya cargó y el navegador está libre, o apenas la persona baja. Así no
 * compiten con lo primero que se ve. Con "reducir movimiento" no se descargan.
 */
export function MotionLoader() {
  const [ready, setReady] = React.useState(false)
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let idle = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const start = () => setReady(true)
    const whenIdle = () => {
      // Safari no tiene requestIdleCallback.
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(start, { timeout: 2500 })
      else timer = setTimeout(start, 600)
    }
    window.addEventListener("scroll", start, { once: true, passive: true })
    if (document.readyState === "complete") whenIdle()
    else window.addEventListener("load", whenIdle, { once: true })
    return () => {
      window.removeEventListener("scroll", start)
      window.removeEventListener("load", whenIdle)
      if (idle) window.cancelIdleCallback(idle)
      clearTimeout(timer)
    }
  }, [])
  return ready ? <MotionDirector /> : null
}
