"use client"

import * as React from "react"
import { Check, X } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * "Lo que cambia cuando dejas el cuaderno": al bajar, cada problema del cuaderno se tacha a lápiz, línea por línea,
 * y su par con OrdenSimple se marca con el visto bueno. Va ligado al scroll (avanza y retrocede con él).
 * GSAP se descarga recién cuando la lista está por aparecer. Sin JavaScript o con "reducir movimiento", se ve directamente tachado y marcado.
 */
export function NotebookStrike({ rows }: { rows: { before: string; after: string }[] }) {
  const root = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const el = root.current
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let cancelled = false
    let ctx: { revert: () => void } | undefined
    const start = async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      if (cancelled) return
      gsap.registerPlugin(ScrollTrigger)
      ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>("[data-row]", root.current).forEach((row) => {
          const strike = row.querySelector<HTMLElement>("[data-strike]")
          const check = row.querySelector<HTMLElement>("[data-check]")
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: row, start: "top 80%", end: "top 45%", scrub: 0.5 },
          })
          // El lápiz recorre el texto de principio a fin, también cuando ocupa dos líneas.
          tl.fromTo(strike, { "--strike": "0%" }, { "--strike": "100%", duration: 1 })
            .fromTo(row.querySelector("[data-before]"), { opacity: 1 }, { opacity: 0.55, duration: 0.6 }, 0.4)
            .fromTo(check, { scale: 0, rotate: -25 }, { scale: 1, rotate: 0, duration: 0.35, ease: "back.out(2.5)" }, 0.75)
        })
      }, el)
    }
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        near.disconnect()
        void start()
      },
      { rootMargin: "800px 0px" },
    )
    near.observe(el)
    return () => {
      cancelled = true
      near.disconnect()
      ctx?.revert()
    }
  }, [])

  return (
    <div ref={root} className="overflow-hidden rounded-2xl border bg-card">
      <div className="hidden grid-cols-2 border-b text-sm font-medium sm:grid">
        <p className="bg-muted/40 py-3.5 pr-5 pl-12 leading-7 text-muted-foreground">Con el cuaderno</p>
        <p className="border-l px-5 py-3.5 leading-7">Con OrdenSimple</p>
      </div>
      <ul>
        {rows.map((row, i) => (
          // En el celular bastan las cuatro primeras: las demás se ven desde tablet.
          <li key={row.after} data-row className={cn("grid sm:grid-cols-2", i > 3 && "max-sm:hidden")}>
            <p data-before className="relative bg-muted/40 py-3.5 pr-5 pl-12 leading-7 text-pretty text-muted-foreground max-sm:pt-4 max-sm:pb-1 max-sm:text-sm max-sm:leading-6 sm:shadow-[inset_0_-1px_0_var(--border)]">
              <X className="absolute top-5 left-4 size-4 sm:top-[1.3rem] text-muted-foreground/70" aria-hidden />
              <span className="sr-only">Antes: </span>
              <span data-strike className="notebook-strike">
                {row.before}
              </span>
            </p>
            <p className="flex gap-2.5 px-5 py-3.5 leading-7 font-medium max-sm:gap-4 max-sm:bg-muted/40 max-sm:px-4 max-sm:pt-1 max-sm:pb-4 max-sm:leading-6 text-pretty shadow-[inset_0_-1px_0_var(--border)] sm:border-l">
              <Check data-check className="mt-1 size-4 shrink-0 text-primary sm:mt-1.5" />
              <span data-after>{row.after}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
