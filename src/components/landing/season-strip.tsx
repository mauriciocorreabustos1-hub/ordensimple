"use client"

import * as React from "react"
import { Snowflake } from "lucide-react"
import { LOGO_SEASON } from "@/components/app/logo"
import { SignupLink } from "@/components/landing/signup-link"

/** Código de Navidad (se crea en la migración 20261207120000_codigo_temporada): 30 % en el primer mes. */
const SEASON_CODE = "NAVIDAD30"

/** Hasta cuándo se muestra la franja de fiestas (7 de enero de 2027, hora de Chile). */
const SEASON_END = Date.parse("2027-01-07T00:00:00-03:00")

const noop = () => () => {}

/** Franja fina de temporada sobre la cabecera. Se oculta sola cuando termina la temporada. */
export function SeasonStrip() {
  // En el servidor se muestra; en el navegador se revisa la fecha real (la página puede haberse armado antes).
  const over = React.useSyncExternalStore(
    noop,
    () => Date.now() >= SEASON_END,
    () => false,
  )
  if (LOGO_SEASON !== "navidad" || over) return null
  return (
    <div className="relative z-40 bg-[#b3202f] text-[#fff8ec]">
      <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-2 text-center text-[12.5px] max-sm:px-2 leading-5 sm:px-6 sm:text-sm">
        <Snowflake className="size-3.5 shrink-0 opacity-80 max-sm:hidden" aria-hidden />
        <span>
          <span className="max-sm:hidden">
            <span className="font-semibold">Felices Fiestas.</span> Usa el código{" "}
          </span>
          <span className="rounded-sm border border-dashed border-[#fff8ec]/70 px-1.5 font-mono font-semibold tracking-wide">{SEASON_CODE}</span>{" "}
          <span className="max-sm:hidden">y paga </span>30 % menos tu primer mes.{" "}
          <SignupLink
            inApp={`/dashboard/plan?codigo=${SEASON_CODE}#canjear`}
            loggedInLabel="Usar mi código"
            className="font-semibold whitespace-nowrap text-[#ffd27a] underline underline-offset-4 hover:text-white"
          >
            <span className="sm:hidden">Usarlo</span>
            <span className="max-sm:hidden">Comenzar gratis</span>
          </SignupLink>
        </span>
        <Snowflake className="size-3.5 shrink-0 opacity-80 max-sm:hidden" aria-hidden />
      </p>
    </div>
  )
}
