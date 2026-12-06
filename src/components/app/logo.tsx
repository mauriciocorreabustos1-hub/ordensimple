import Link from "next/link"
import { cn } from "@/lib/utils"

/**
 * Logo de temporada. Con "navidad", el isotipo pasa a la versión navideña (fondo oscuro, gorro y copos de nieve).
 * Para volver al logo de siempre, cambia esto a null.
 */
export const LOGO_SEASON: "navidad" | null = "navidad"

/** Isotipo: tres barras ordenadas que crecen y un punto que remata lo simple. */
export function LogoMark({ className }: { className?: string }) {
  if (LOGO_SEASON === "navidad") return <ChristmasMark className={className} />
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="64" height="64" rx="15" fill="var(--primary)" />
      <rect x="14" y="36" width="9" height="14" rx="4.5" fill="var(--primary-foreground)" />
      <rect x="27.5" y="28" width="9" height="22" rx="4.5" fill="var(--primary-foreground)" />
      <rect x="41" y="26" width="9" height="24" rx="4.5" fill="var(--primary-foreground)" />
      <circle cx="45.5" cy="17.5" r="4.5" fill="#f2a649" />
    </svg>
  )
}

/** Copo de nieve de tres trazos. */
function Flake({ x, y, r }: { x: number; y: number; r: number }) {
  const d = r * 0.866
  const h = r / 2
  return (
    <g stroke="#7d8481" strokeWidth={r * 0.28} strokeLinecap="round">
      <line x1={x} y1={y - r} x2={x} y2={y + r} />
      <line x1={x - d} y1={y - h} x2={x + d} y2={y + h} />
      <line x1={x - d} y1={y + h} x2={x + d} y2={y - h} />
    </g>
  )
}

/** Versión navideña: las mismas tres barras, la más alta en verde y con gorro. */
function ChristmasMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="64" height="64" rx="15" fill="#161b19" />
      <g fill="#5d6461">
        <circle cx="10" cy="14" r="1.1" />
        <circle cx="30" cy="10.8" r="1" />
        <circle cx="24.5" cy="16" r="0.55" />
        <circle cx="20" cy="23" r="0.75" />
        <circle cx="8" cy="29" r="0.6" />
        <circle cx="57" cy="35.5" r="0.75" />
        <circle cx="58" cy="48.5" r="0.6" />
      </g>
      <Flake x={17.3} y={11.4} r={3.6} />
      <Flake x={30} y={19} r={2.3} />
      <rect x="14" y="37" width="9" height="16" rx="4.5" fill="#f2efe8" />
      <rect x="27.5" y="29" width="9" height="24" rx="4.5" fill="#f2efe8" />
      <rect x="41" y="21" width="9" height="32" rx="4.5" fill="#22b866" />
      {/* Gorro sobre la barra más alta. */}
      <path d="M40.6 17.4C41 11.6 45.6 8.3 52.6 8.6C51.6 11.2 51.2 14.2 51.4 17.4Z" fill="#d9363e" />
      <path d="M52.6 8.6C51.6 11.2 51.2 14.2 51.4 17.4H48.6C48.4 13.6 49.8 10.4 52.6 8.6Z" fill="#b02a31" />
      <rect x="39.4" y="16.4" width="13.2" height="4" rx="2" fill="#f2efe8" />
      <circle cx="54.6" cy="8.4" r="3" fill="#f2efe8" />
    </svg>
  )
}

export function Logo({ href = "/", className, onDark }: { href?: string; className?: string; /** Sobre fondo verde oscuro. */ onDark?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-lg">
        Orden<span className={onDark ? (LOGO_SEASON === "navidad" ? "text-[#22b866]" : "text-[#7fd8b4]") : "text-primary"}>Simple</span>
      </span>
    </Link>
  )
}
