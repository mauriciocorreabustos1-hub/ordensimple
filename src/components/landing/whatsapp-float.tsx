"use client"

import * as React from "react"
import { WhatsAppIcon } from "@/components/landing/social-links"
import { WHATSAPP } from "@/lib/contact"
import { cn } from "@/lib/utils"

function onScroll(cb: () => void) {
  window.addEventListener("scroll", cb, { passive: true })
  return () => window.removeEventListener("scroll", cb)
}

/** Botón flotante para escribirnos por WhatsApp desde la página pública. */
export function WhatsAppFloat() {
  // En el celular aparece al pasar la primera pantalla: ahí tapaba los botones y las cifras de la portada.
  const past = React.useSyncExternalStore(
    onScroll,
    () => window.scrollY > window.innerHeight * 0.6,
    () => false,
  )
  return (
    <a
      href={WHATSAPP.link()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Escríbenos por WhatsApp (${WHATSAPP.display})`}
      className={cn(
        "group fixed right-3 bottom-3 z-40 flex items-center gap-2 rounded-full bg-[#25d366] p-3 text-white shadow-lg transition-[transform,opacity,visibility] duration-300 hover:scale-105 sm:right-4 sm:bottom-4 sm:p-3.5 sm:pr-5 sm:shadow-xl",
        !past && "max-sm:invisible max-sm:translate-y-4 max-sm:opacity-0",
      )}
    >
      <WhatsAppIcon className="size-6 sm:size-7" />
      <span className="hidden text-sm font-semibold sm:inline">¿Dudas? Escríbenos</span>
    </a>
  )
}
