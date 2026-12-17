/**
 * La frase de la portada: qué hace OrdenSimple, dicho en una línea. Quieta y compacta (antes se escribía al hacer
 * scroll y ocupaba una pantalla entera); el círculo a mano queda dibujado sobre la idea principal.
 */
export function Manifesto() {
  return (
    <section className="ruled-page overflow-x-clip border-b">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16 md:py-20 lg:pl-16">
        <p className="max-w-4xl font-display text-[length:clamp(1.15rem,5.9vw,1.75rem)] sm:text-[length:clamp(1.75rem,3.6vw,3.25rem)] leading-[1.15] font-semibold tracking-tight text-balance">
          Cada venta, cada fiado y cada producto que se acaba queda anotado solo. Tú atiendes a tu cliente.{" "}
          <span className="relative inline-block text-primary max-sm:mt-3 max-sm:ml-2 max-sm:whitespace-nowrap">
            OrdenSimple lleva la cuenta.
            <svg
              aria-hidden
              viewBox="0 0 800 140"
              preserveAspectRatio="none"
              className="pointer-events-none absolute -top-[30%] -left-[4%] h-[165%] w-[108%] sm:-top-[9%] sm:h-[122%] overflow-visible text-primary"
            >
              <path
                d="M430 10 C 640 6 794 34 790 72 C 786 112 600 132 380 130 C 170 128 8 108 12 68 C 16 30 190 8 470 12 C 540 13 600 20 636 28"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </p>
      </div>
    </section>
  )
}
