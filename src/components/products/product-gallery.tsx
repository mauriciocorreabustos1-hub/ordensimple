"use client"

import * as React from "react"
import { ImagePlus, Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { ProductImage } from "@/components/products/product-image"
import { IMAGE_ACCEPT, isImageFile, shrinkImage } from "@/lib/image-shrink"
import { addGalleryPhoto, removeGalleryPhoto } from "@/server/actions/product-photo"

/** Más fotos para la ficha del producto en la tienda online (la principal se cambia en la lista). Se guardan al subirlas. */
export function ProductGallery({ productId, name, initial }: { productId: string; name: string; initial: string[] }) {
  const input = React.useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = React.useState(initial)
  const [pending, startTransition] = React.useTransition()
  function pick(file: File | undefined) {
    if (!file) return
    if (!isImageFile(file)) return void toast.error("Elige una imagen (foto, PNG, JPG o HEIC).")
    startTransition(async () => {
      try {
        const r = await addGalleryPhoto(productId, await shrinkImage(file, 1000, false, "webp", 560 * 1024))
        if (r.ok && r.data) setPhotos(r.data.gallery)
        else toast.error(r.message)
      } catch {
        toast.error("No pudimos leer esa imagen. Prueba con otra.")
      }
      if (input.current) input.current.value = ""
    })
  }
  const remove = (url: string) =>
    startTransition(async () => {
      const r = await removeGalleryPhoto(productId, url)
      if (r.ok) setPhotos((p) => p.filter((x) => x !== url))
      else toast.error(r.message)
    })
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Más fotos para tu tienda online</p>
      <div className="flex flex-wrap gap-2">
        {photos.map((url, i) => (
          <span key={url} className="relative">
            <ProductImage name={`${name}, foto ${i + 2}`} url={url} className="size-16" />
            <button type="button" onClick={() => remove(url)} disabled={pending} aria-label={`Quitar la foto ${i + 2}`} className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border bg-background shadow-sm">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        {photos.length < 5 ? (
          <button type="button" onClick={() => input.current?.click()} disabled={pending} aria-label="Agregar otra foto" className="flex size-16 items-center justify-center rounded-lg border border-dashed text-muted-foreground hover:border-primary hover:text-primary">
            {pending ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          </button>
        ) : null}
      </div>
      <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  )
}
