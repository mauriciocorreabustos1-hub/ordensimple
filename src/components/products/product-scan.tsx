"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import type { PickProduct } from "@/components/app/product-picker"
import { AppModal } from "@/components/app/app-modal"
import { badReadToast, useBarcodeScan, useFindScanned, useScalePlu } from "@/components/app/scan-listener"
import { EMPTY_PRODUCT, ProductForm, type ProductExtras } from "@/components/products/product-form"
import { findByCode } from "@/lib/barcodes"

/**
 * En Productos, el lector funciona sin tocar nada: si el código ya está, se muestra ese producto;
 * si no, se abre “Nuevo producto” con el código puesto. También llega aquí desde la caja (“Crear producto”).
 */
export function ProductScan({
  products,
  startCode,
  currency,
  categories,
  pickable,
  extras,
}: {
  products: { id: string; codes: string[]; price: number; saleUnit: string }[]
  /** Código con que se llegó desde otra pantalla (?nuevo=…). */
  startCode: string | null
  currency: string
  categories: string[]
  pickable: PickProduct[]
  extras: ProductExtras
}) {
  const router = useRouter()
  const path = usePathname()
  const [code, setCode] = React.useState<string | null>(() => (startCode && !findByCode(products, startCode) ? startCode : null))

  // Si el código ya estaba en un producto, se muestra ese producto en vez de crear otro.
  React.useEffect(() => {
    if (startCode && findByCode(products, startCode)) router.replace(`${path}?q=${encodeURIComponent(startCode)}`)
  }, [startCode, products, router, path])

  const findScanned = useFindScanned()
  const scalePlu = useScalePlu()
  useBarcodeScan((scanned) => {
    const hit = findScanned(products, scanned)
    // Una etiqueta de balanza muestra su producto (por su código, sin el peso); no se crea uno nuevo.
    if (hit) router.push(`${path}?q=${encodeURIComponent(hit.quantity === null ? scanned : hit.product.codes[0])}`)
    else {
      const plu = scalePlu(scanned)
      if (plu || !badReadToast(scanned)) setCode(plu ?? scanned)
    }
  })

  const close = () => {
    setCode(null)
    if (startCode) router.replace(path)
  }
  return (
    <AppModal open={code !== null} onOpenChange={(o) => !o && close()} title="Nuevo producto" description={code ? `Con el código ${code}, que todavía no está en tus productos.` : undefined}>
      {code !== null ? (
        <ProductForm
          key={code}
          initial={{ ...EMPTY_PRODUCT, codes: [code] }}
          currency={currency}
          categories={categories}
          products={pickable}
          extras={extras}
          onDone={() => {
            setCode(null)
            router.replace(`${path}?q=${encodeURIComponent(code)}`)
          }}
        />
      ) : null}
    </AppModal>
  )
}
