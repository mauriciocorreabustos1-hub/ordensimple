"use client"

import * as React from "react"
import { Snowflake } from "lucide-react"
import { LOGO_SEASON } from "@/components/app/logo"
import { SignupLink } from "@/components/landing/signup-link"

/** Hasta cuándo se muestra la franja de fiestas (7 de enero de 2027, hora de Chile). */
const SEASON_END = Date.parse("2027-01-07T00:00:00-03:00")

/** Franja fina de temporada sobre la cabecera. Se oculta sola cuando termina la temporada. */
export function SeasonStrip() {
  const [over, setOver] = React.useState(false)
  React.useEffect(() => {
    if (Date.now() >= SEASON_END) setOver(true)
  }, [])
  if (LOGO_SEASON !== "navidad" || over) return null
  return (
    <div className="relative z-40 bg-[#b3202f] text-[#fff8ec]">
      <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-2 text-center text-[13px] leading-5 sm:px-6 sm:text-sm">
        <Snowflake className="size-3.5 shrink-0 opacity-80" aria-hidden />
        <span>
          <span className="font-semibold">Felices Fiestas.</span> Ordena tu negocio para el 2027.{" "}
          <SignupLink className="font-semibold whitespace-nowrap text-[#ffd27a] underline underline-offset-4 hover:text-white">Comenzar gratis</SignupLink>
        </span>
        <Snowflake className="size-3.5 shrink-0 opacity-80 max-sm:hidden" aria-hidden />
      </p>
    </div>
  )
}
