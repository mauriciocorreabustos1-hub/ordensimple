import Image from "next/image"
import { cn } from "@/lib/utils"

/**
 * Una pantalla real de la app dentro de un celular. `cut`: el celular sale cortado por abajo, como si asomara
 * desde el borde de la sección.
 */
export function PhoneFrame({
  src,
  width,
  height,
  alt,
  image,
  cut,
  className,
}: {
  cut?: boolean
  className?: string
} & (
  | { src: string; width: number; height: number; alt: string; image?: undefined }
  /** La imagen ya armada (la principal de la portada usa HeroImage). */
  | { image: React.ReactNode; src?: undefined; width?: undefined; height?: undefined; alt?: undefined }
)) {
  return (
    <div
      className={cn(
        "mx-auto w-full overflow-hidden border-[7px] border-[#13201c] bg-[#f7faf8] shadow-[0_24px_50px_-24px_rgb(0_0_0/0.45)]",
        cut ? "rounded-t-[2.1rem] border-b-0" : "rounded-[2.1rem]",
        className,
      )}
    >
      <div aria-hidden className="flex h-6 items-center justify-center">
        <span className="h-1.5 w-14 rounded-full bg-[#13201c]/80" />
      </div>
      {src ? <Image src={src} width={width} height={height} alt={alt} sizes="304px" className="h-auto w-full" /> : image}
    </div>
  )
}
