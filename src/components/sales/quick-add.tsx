"use client"

import * as React from "react"
import { Search } from "lucide-react"
import { scanBeep, type ScanFeedback } from "@/components/app/barcode-scanner"
import { Input } from "@/components/ui/input"
import { scanToast, unknownCodeToast, useFindScanned, useScalePlu } from "@/components/app/scan-listener"
import { useRouter } from "next/navigation"
import { formatMoney } from "@/lib/currency"
import { allowsDecimals, formatQuantity, SALE_UNIT_INFO, saleUnitOf } from "@/lib/units"
import { cn } from "@/lib/utils"

type Item = { id: string; name: string; price: number; stock: number; trackStock: boolean; codes?: string[]; saleUnit?: string }

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

/** Productos cuyo nombre tiene todas las palabras escritas; primero los que empiezan así. */
export function searchProducts<T extends { name: string }>(products: T[], text: string, limit = 6) {
  const words = plain(text).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits = products.flatMap((p) => {
    const name = plain(p.name)
    return words.every((w) => name.includes(w)) ? [{ p, first: name.startsWith(words[0]) ? 0 : 1 }] : []
  })
  return hits.sort((a, b) => a.first - b.first).slice(0, limit).map((h) => h.p)
}

/**
 * Agregar a la venta escribiendo unas letras y Enter. También sirve con un lector de códigos USB o Bluetooth, que
 * escribe el código y termina con Enter.
 */
export function QuickAdd<T extends Item>({ products, onCode, onPick, currency }: { products: T[]; onCode: (code: string) => ScanFeedback; onPick: (product: T) => void; currency: string }) {
  const router = useRouter()
  const findScanned = useFindScanned()
  const scalePlu = useScalePlu()
  const [text, setText] = React.useState("")
  const [active, setActive] = React.useState(0)
  const listId = React.useId()
  const input = React.useRef<HTMLInputElement>(null)
  const matches = React.useMemo(() => searchProducts(products, text), [products, text])

  function clear() {
    setText("")
    setActive(0)
    input.current?.focus()
  }
  function pick(p: T) {
    onPick(p)
    clear()
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!matches.length) return
      e.preventDefault()
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length)
    } else if (e.key === "Escape" && text) {
      e.preventDefault()
      e.stopPropagation()
      clear()
    } else if (e.key === "Enter") {
      // Enter agrega el producto; no guarda la venta.
      e.preventDefault()
      const code = text.trim()
      if (!code) return
      // Un código (solo números, como los de barra) se busca exacto: nunca cae en otro producto por parecido.
      const isCode = /^\d{6,}$/.test(code)
      if (findScanned(products, code)) {
        const r = onCode(code)
        scanToast(r.ok, r.message)
        scanBeep(r.ok)
        clear()
      } else if (matches[active] && !isCode) pick(matches[active])
      else {
        if (isCode) unknownCodeToast(code, router.push, scalePlu(code))
        else scanToast(false, `No hay un producto llamado “${code}”.`)
        scanBeep(false)
        input.current?.select()
      }
    }
  }

  return (
    <div className="grid gap-1">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
          aria-label="Buscar un producto para agregarlo"
          placeholder="Escribe un producto o su código"
          className="h-11 pl-9 text-base"
          maxLength={100}
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Productos encontrados" className={cn("overflow-hidden rounded-xl border bg-card", !matches.length && "hidden")}>
        {matches.map((p, i) => (
          <li
            key={p.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            // Antes de que el campo pierda el foco, para que el toque no se pierda en el celular.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(p)}
            className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-accent", i > 0 && "border-t", i === active && "bg-accent")}
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{p.name}</span>
              {p.trackStock ? <span className={cn("block text-xs", p.stock > 0 ? "text-muted-foreground" : "text-warning")}>{p.stock > 0 ? `Quedan ${formatQuantity(p.stock, p.saleUnit)}` : "Sin stock"}</span> : null}
            </span>
            <span className="tabular shrink-0 font-semibold">
              {formatMoney(p.price, currency)}
              {allowsDecimals(p.saleUnit) ? <span className="font-normal text-muted-foreground"> /{SALE_UNIT_INFO[saleUnitOf(p.saleUnit)].short}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
