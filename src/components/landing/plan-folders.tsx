"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

type Plan = { id: string; name: string; price: string }

/**
 * Los planes como carpetas del archivador. En el celular se ve una a la vez y se cambia con las pestañas (cada una
 * con su precio, para comparar sin bajar); desde tablet se ven todas juntas.
 */
export function PlanFolders({ plans, children }: { plans: Plan[]; children: React.ReactNode }) {
  const [active, setActive] = React.useState(plans[0].id)
  const box = React.useRef<HTMLDivElement>(null)

  function onKey(e: React.KeyboardEvent) {
    const i = plans.findIndex((p) => p.id === active)
    const next = e.key === "ArrowRight" ? (i + 1) % plans.length : e.key === "ArrowLeft" ? (i - 1 + plans.length) % plans.length : null
    if (next === null) return
    e.preventDefault()
    setActive(plans[next].id)
    box.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus()
  }

  return (
    <div ref={box}>
      <div role="tablist" aria-label="Planes" onKeyDown={onKey} className="relative z-10 -mb-px grid grid-cols-3 gap-1 sm:hidden">
        {plans.map((p) => {
          const on = p.id === active
          const green = p.id === "PRO"
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`plan-${p.id.toLowerCase()}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(p.id)}
              className={cn(
                "min-h-14 rounded-t-xl border border-b-0 px-2 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                on ? (green ? "border-deep bg-deep text-deep-foreground" : "bg-card") : "border-transparent bg-foreground/[0.07] text-foreground/75",
              )}
            >
              <span className="block pl-1 font-display text-base leading-tight font-semibold">{p.name}</span>
              <span className="tabular block pl-1 text-xs opacity-80">{p.price}</span>
            </button>
          )
        })}
      </div>
      {/* El plan elegido se marca aquí y el CSS esconde los otros solo en el celular: todos siguen en la página. */}
      <div
        data-active={active}
        className={cn(
          "mx-auto grid max-w-xl sm:gap-6 lg:max-w-none lg:grid-cols-3 lg:items-start lg:gap-4",
          active !== "FREE" && "max-sm:[&>[data-plan=FREE]]:hidden",
          active !== "PRO" && "max-sm:[&>[data-plan=PRO]]:hidden",
          active !== "BUSINESS" && "max-sm:[&>[data-plan=BUSINESS]]:hidden",
        )}
      >
        {children}
      </div>
    </div>
  )
}
