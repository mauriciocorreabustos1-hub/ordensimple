"use client"

import * as React from "react"
import { toast } from "sonner"
import { ScanButton } from "@/components/app/barcode-scanner"
import { Input } from "@/components/ui/input"
import { findByCode } from "@/lib/barcodes"

export type PickProduct = {
  id: string
  name: string
  codes?: string[]
  stock: number
  saleUnit: string
  /** Null: quien mira no ve costos. */
  cost: number | null
  price: number
}

/** Elegir un producto escribiendo su nombre (con sugerencias) o escaneándolo. */
export function ProductPicker({
  products,
  value,
  text: initialText = "",
  onPick,
  onText,
  label = "Producto",
  exclude = [],
}: {
  products: PickProduct[]
  /** Id elegido ("" si todavía no). */
  value: string
  /** Texto con que parte, si no es del catálogo. */
  text?: string
  onPick: (product: PickProduct | null) => void
  /** Si se acepta algo que no está en el catálogo (pedidos): recibe el texto. */
  onText?: (text: string) => void
  label?: string
  /** Ids que ya están en la lista. */
  exclude?: string[]
}) {
  const listId = React.useId()
  const chosen = products.find((p) => p.id === value)
  const [text, setText] = React.useState(chosen?.name ?? initialText)
  const options = products.filter((p) => p.id === value || !exclude.includes(p.id))

  function change(next: string) {
    setText(next)
    const found = options.find((p) => p.name.toLowerCase() === next.trim().toLowerCase()) ?? null
    onPick(found)
    if (!found) onText?.(next)
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Input
        list={listId}
        value={text}
        onChange={(e) => change(e.target.value)}
        aria-label={label}
        placeholder="Escribe o escanea"
        className="h-10 min-w-0 flex-1"
        maxLength={100}
        autoComplete="off"
      />
      <datalist id={listId}>
        {options.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <ScanButton
        size="icon"
        label={`Escanear ${label.toLowerCase()}`}
        onResult={(code) => {
          const found = findByCode(options, code)
          if (found) change(found.name)
          else toast.error(`No hay un producto con el código ${code}.`)
        }}
      />
    </div>
  )
}
