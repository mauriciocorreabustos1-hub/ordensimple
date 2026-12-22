"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "cn"

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()

/** Escribe un valor como si lo hubiera tecleado la persona (así el onChange de React se entera). */
function typeInto(el: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

/**
 * Sugerencias con nuestro propio menú en vez del del navegador (que en cada equipo se ve distinto).
 * Lee las opciones del <datalist> de siempre, así que en cada pantalla basta con el `list="…"` de siempre.
 */
function Suggestions({ input, listId }: { input: React.RefObject<HTMLInputElement | null>; listId: string }) {
  const menuId = React.useId()
  const [open, setOpen] = React.useState(false)
  const [items, setItems] = React.useState<string[]>([])
  const [active, setActive] = React.useState(-1)
  const [place, setPlace] = React.useState<{ host: HTMLElement; top: number; left: number; width: number } | null>(null)

  const refresh = React.useCallback(() => {
    const el = input.current
    const list = document.getElementById(listId)
    if (!el || !list) return setOpen(false)
    const q = plain(el.value)
    const all = [...new Set([...list.querySelectorAll("option")].map((o) => o.value).filter(Boolean))]
    const shown = all.filter((v) => !q || (plain(v).includes(q) && plain(v) !== q)).slice(0, 50)
    setItems(shown)
    setActive(-1)
    setOpen(shown.length > 0)
  }, [input, listId])

  // El menú va dentro del diálogo en que está el campo (si va afuera, el diálogo lo toma como un clic fuera y se cierra).
  const measure = React.useCallback(() => {
    const el = input.current
    if (!el) return
    const host = (el.closest("[role='dialog']") as HTMLElement | null) ?? document.body
    const r = el.getBoundingClientRect()
    const h = host === document.body ? { top: -window.scrollY, left: -window.scrollX } : host.getBoundingClientRect()
    setPlace({ host, top: r.bottom - h.top + host.scrollTop + 4, left: r.left - h.left + host.scrollLeft, width: r.width })
  }, [input])

  React.useEffect(() => {
    const el = input.current
    if (!el) return
    const show = () => {
      measure()
      refresh()
    }
    const hide = () => setOpen(false)
    el.addEventListener("focus", show)
    el.addEventListener("input", show)
    el.addEventListener("blur", hide)
    return () => {
      el.removeEventListener("focus", show)
      el.removeEventListener("input", show)
      el.removeEventListener("blur", hide)
    }
  }, [input, measure, refresh])

  React.useEffect(() => {
    if (!open) return
    window.addEventListener("scroll", measure, true)
    window.addEventListener("resize", measure)
    return () => {
      window.removeEventListener("scroll", measure, true)
      window.removeEventListener("resize", measure)
    }
  }, [open, measure])

  const pick = (value: string) => {
    const el = input.current
    if (!el) return
    typeInto(el, value)
    setOpen(false)
  }

  // Teclado: flechas para moverse, Enter para elegir, Escape para cerrar (sin cerrar el diálogo).
  React.useEffect(() => {
    const el = input.current
    if (!el) return
    el.setAttribute("aria-expanded", String(open))
    el.setAttribute("aria-controls", menuId)
    if (open && active >= 0) el.setAttribute("aria-activedescendant", `${menuId}-${active}`)
    else el.removeAttribute("aria-activedescendant")
    const onKey = (e: KeyboardEvent) => {
      if (!open) {
        if (e.key === "ArrowDown") {
          measure()
          refresh()
        }
        return
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        setActive((a) => (e.key === "ArrowDown" ? (a + 1) % items.length : a <= 0 ? items.length - 1 : a - 1))
      } else if (e.key === "Enter" && active >= 0) {
        e.preventDefault()
        pick(items[active])
      } else if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    }
    el.addEventListener("keydown", onKey)
    return () => el.removeEventListener("keydown", onKey)
  })

  React.useEffect(() => {
    if (active >= 0) document.getElementById(`${menuId}-${active}`)?.scrollIntoView({ block: "nearest" })
  }, [active, menuId])

  if (!open || !place) return null
  return createPortal(
    <ul
      id={menuId}
      role="listbox"
      style={{ top: place.top, left: place.left, width: Math.max(place.width, 160) }}
      className="absolute z-[100] max-h-60 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none"
    >
      {items.map((v, i) => (
        <li
          key={v}
          id={`${menuId}-${i}`}
          role="option"
          aria-selected={i === active}
          // Sin perder el foco del campo al tocar.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => pick(v)}
          onPointerMove={() => setActive(i)}
          className={cn("cursor-pointer rounded-md px-2.5 py-2 text-sm", i === active && "bg-accent text-accent-foreground")}
        >
          {v}
        </li>
      ))}
    </ul>,
    place.host,
  )
}

function Input({ className, type, list, ref, ...props }: React.ComponentProps<"input">) {
  const own = React.useRef<HTMLInputElement | null>(null)
  const setRef = React.useCallback(
    (el: HTMLInputElement | null) => {
      own.current = el
      if (typeof ref === "function") ref(el)
      else if (ref) ref.current = el
    },
    [ref],
  )
  return (
    <>
      <input
        ref={setRef}
        type={type}
        data-slot="input"
        {...(list ? { role: "combobox", "aria-autocomplete": "list" as const, "aria-expanded": false, autoComplete: "off" } : {})}
        className={cn(
          "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
          className
        )}
        {...props}
      />
      {list ? <Suggestions input={own} listId={list} /> : null}
    </>
  )
}

export { Input }
