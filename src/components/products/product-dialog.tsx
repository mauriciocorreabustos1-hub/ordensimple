"use client"

import * as React from "react"
import { Pencil, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { PickProduct } from "@/components/app/product-picker"
import { AppModal } from "@/components/app/app-modal"
import { EMPTY_PRODUCT, ProductForm, type ProductExtras, type ProductFormValues } from "@/components/products/product-form"

export function ProductDialog({
  productId,
  initial,
  currency,
  categories,
  products,
  extras,
}: {
  productId?: string
  initial?: ProductFormValues
  currency: string
  categories: string[]
  products?: PickProduct[]
  extras?: ProductExtras
}) {
  const [open, setOpen] = React.useState(false)
  const editing = Boolean(productId)
  return (
    <>
      {editing ? (
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label="Editar producto">
          <Pencil />
        </Button>
      ) : (
        <Button size="lg" className="h-10 px-4" onClick={() => setOpen(true)}>
          <Plus />
          Nuevo producto
        </Button>
      )}
      <AppModal open={open} onOpenChange={setOpen} title={editing ? "Editar producto" : "Nuevo producto"}>
        {open ? (
          <ProductForm
            productId={productId}
            initial={initial ?? EMPTY_PRODUCT}
            currency={currency}
            categories={categories}
            products={products}
            extras={extras}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </AppModal>
    </>
  )
}
