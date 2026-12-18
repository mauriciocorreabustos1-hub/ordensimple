import { getImageProps } from "next/image"

const EMPTY = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="
const PHONE = "(max-width: 639.98px)"
const DESKTOP = "(min-width: 640px)"

/**
 * Imagen principal de la portada (lo más grande que se ve al abrir). Se pide de inmediato, sin carga diferida, y
 * solo en la pantalla que la muestra (`on`): en la otra, <picture> entrega un pixel vacío y no se descarga nada.
 */
export function HeroImage({ src, width, height, sizes, alt, on }: { src: string; width: number; height: number; sizes: string; alt: string; on: "phone" | "desktop" }) {
  const { props } = getImageProps({ src, width, height, sizes, alt, loading: "eager", fetchPriority: "high", className: "h-auto w-full" })
  return (
    <>
      <link rel="preload" as="image" href={props.src} imageSrcSet={props.srcSet} imageSizes={sizes} media={on === "phone" ? PHONE : DESKTOP} fetchPriority="high" />
      <picture>
        <source media={on === "phone" ? DESKTOP : PHONE} srcSet={EMPTY} />
        {/* eslint-disable-next-line jsx-a11y/alt-text -- los datos (también el alt) vienen de next/image (getImageProps) */}
        <img {...props} />
      </picture>
    </>
  )
}
