"use client"

import Image from "next/image"
import { Tabs as TabsPrimitive } from "radix-ui"
import { PhoneFrame } from "@/components/landing/phone-frame"
import { cn } from "@/lib/utils"

// "Un día de trabajo": tres pantallas reales de la app (cuenta de demostración, datos de ejemplo), en el orden en que
// se usan. Cada una dice qué problema resuelve, cómo funciona y qué gana el negocio. Las imágenes están en /public/producto.
const SCREENS = [
  {
    id: "venta",
    when: "Durante el día",
    label: "Registrar venta",
    short: "Vender",
    phone: { src: "/producto/venta.jpg", width: 1024, height: 1370 },
    src: "/producto/venta.jpg",
    width: 1024,
    height: 1370,
    alt: "Registrar venta en OrdenSimple: dos productos, pago en efectivo y el vuelto calculado",
    problem: "Anotar “cuando haya un rato” y que se olviden ventas.",
    how: "Eliges los productos o los escaneas, marcas cómo te pagaron y, si es en efectivo, calcula el vuelto.",
    gain: "Cada venta queda anotada en segundos y el stock se descuenta solo.",
  },
  {
    id: "caja",
    when: "Al cerrar",
    label: "Cierre de caja",
    short: "Cerrar caja",
    phone: { src: "/producto/movil-caja.jpg", width: 975, height: 1305 },
    pro: true,
    src: "/producto/caja.jpg",
    width: 1840,
    height: 1400,
    alt: "Cierre de caja en OrdenSimple: ventas del día por medio de pago y cuadre del efectivo",
    problem: "Contar los billetes y no saber si la caja cuadra.",
    how: "Ves lo que vendiste con cada medio de pago y cuánto efectivo debería haber; escribes lo que contaste.",
    gain: "Sabes al tiro si falta o sobra dinero, y cuánto.",
  },
  {
    id: "reportes",
    when: "A fin de mes",
    label: "Reportes",
    short: "Reportes",
    phone: { src: "/producto/movil-reportes.jpg", width: 975, height: 1305 },
    src: "/producto/reportes.jpg",
    width: 1840,
    height: 1400,
    alt: "Reportes en OrdenSimple: vendiste, gastaste y cuánto te quedó, comparado con el período anterior",
    problem: "Vender harto y no saber si de verdad ganaste.",
    how: "Cuánto vendiste, cuánto gastaste y cuánto te quedó, comparado con el período anterior.",
    gain: "Decides con números: precios, gastos y metas del mes que viene.",
  },
] as const

const SPECS = [
  { label: "Funciona en", value: "Celular, computador y tablet" },
  { label: "Sin internet", value: "Las ventas se guardan y se suben solas al volver la señal" },
  { label: "Descargas", value: "Ventas, gastos y reportes en Excel y PDF" },
  { label: "Tus datos", value: "En la nube, con respaldo; solo los ves tú y tu equipo" },
  { label: "Para empezar", value: "Gratis y sin tarjeta" },
]

function ScreenNotes({ screen, className }: { screen: (typeof SCREENS)[number]; className?: string }) {
  return (
    <dl className={cn("space-y-2 text-sm", className)}>
      {[
        ["El problema", screen.problem],
        ["Cómo funciona", screen.how],
        ["Lo que ganas", screen.gain],
      ].map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-semibold text-[#007653]">{k}</dt>
          <dd className="text-pretty text-[#13201c]/80">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ProductShowcase() {
  return (
    <section aria-labelledby="dia-titulo" className="bg-deep text-deep-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 md:py-24">
        <div className="max-w-2xl space-y-3">
          <h2 id="dia-titulo" className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[3.25rem] sm:leading-[1.04]">
            Un día de trabajo, en tres pantallas
          </h2>
          <p className="text-pretty text-deep-foreground/75 sm:text-lg">Pantallas reales de la app, con los datos de ejemplo de un almacén.</p>
        </div>

        <TabsPrimitive.Root defaultValue="venta" orientation="vertical" className="mt-7 grid sm:mt-10 lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-0">
          {/* Las pestañas del archivador: la elegida queda de papel y se une a la pantalla. */}
          <TabsPrimitive.List aria-label="Pantallas de OrdenSimple" className="grid grid-cols-3 gap-1 lg:flex lg:flex-col lg:py-6">
            {SCREENS.map((s, i) => (
              <TabsPrimitive.Trigger
                key={s.id}
                value={s.id}
                className={cn(
                  "group min-h-12 rounded-t-xl border border-b-0 border-deep-foreground/15 px-2 py-3 text-center transition-colors lg:rounded-xl lg:border-b lg:p-4 lg:text-left outline-none focus-visible:ring-2 focus-visible:ring-deep-foreground/60",
                  "hover:bg-deep-foreground/[0.06] data-[state=active]:border-transparent data-[state=active]:bg-[#fbfaf6] data-[state=active]:text-[#13201c]",
                  "lg:rounded-r-none lg:data-[state=active]:-mr-px",
                )}
              >
                <span className="font-display text-[15px] font-semibold whitespace-nowrap lg:hidden">{s.short}</span>
                <span className="flex items-baseline gap-3 max-lg:hidden">
                  <span className="tabular font-mono text-sm text-deep-foreground/60 group-data-[state=active]:text-[#007653]">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-xs text-deep-foreground/60 group-data-[state=active]:text-[#5b6b66]">{s.when}</span>
                    <span className="flex items-center gap-2 font-display text-lg font-semibold">
                      {s.label}
                      {"pro" in s ? (
                        <span className="rounded border border-current/30 px-1 font-sans text-[10px] leading-4 font-semibold opacity-80">Pro</span>
                      ) : null}
                    </span>
                  </span>
                </span>
                <ScreenNotes screen={s} className="mt-3 hidden pl-6 lg:group-data-[state=active]:block" />
              </TabsPrimitive.Trigger>
            ))}
          </TabsPrimitive.List>

          {SCREENS.map((s) => (
            <TabsPrimitive.Content key={s.id} value={s.id} className="outline-none">
              {/* En el celular: la pantalla como se ve en el celular y, debajo, qué resuelve. */}
              <div className={cn("overflow-hidden rounded-b-2xl bg-[#fbfaf6] px-4 pt-6 text-[#13201c] sm:hidden", s.id === "caja" && "rounded-t-2xl", s.id === "venta" && "rounded-tr-2xl", s.id === "reportes" && "rounded-tl-2xl")}>
                <PhoneFrame cut src={s.phone.src} width={s.phone.width} height={s.phone.height} alt={s.alt} className="max-w-[17rem]" />
                <div className="relative -mx-4 border-t border-dashed border-[#13201c]/25 bg-[#fbfaf6] px-5 py-5">
                  <p className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
                    {s.label}
                    {"pro" in s ? <span className="rounded border border-current/30 px-1 font-sans text-[10px] leading-4 font-semibold opacity-80">Pro</span> : null}
                  </p>
                  <ScreenNotes screen={s} />
                </div>
              </div>
              <figure className="overflow-hidden rounded-b-2xl bg-[#fbfaf6] p-3 max-sm:hidden sm:p-5 lg:rounded-2xl lg:rounded-tl-none">
                <div className="overflow-hidden rounded-xl border border-[#13201c]/10 bg-card shadow-[0_30px_60px_-35px_rgb(0_0_0/0.45)]">
                  <div aria-hidden className="flex items-center gap-1.5 border-b bg-muted/60 px-4 py-2.5">
                    <span className="size-2.5 rounded-full bg-foreground/15" />
                    <span className="size-2.5 rounded-full bg-foreground/15" />
                    <span className="size-2.5 rounded-full bg-foreground/15" />
                    <span className="ml-3 font-mono text-[11px] text-muted-foreground">ordensimple.cl · {s.label}</span>
                  </div>
                  <div className={cn("relative aspect-[1840/1400] overflow-hidden", s.id === "venta" && "bg-muted/50")}>
                    <Image
                      src={s.src}
                      alt={s.alt}
                      width={s.width}
                      height={s.height}
                      sizes="(min-width: 1024px) 760px, 100vw"
                      className={cn(
                        s.id === "venta"
                          ? // La ventana de venta, como abierta sobre la app.
                            "absolute bottom-0 left-1/2 w-[52%] max-w-[26rem] -translate-x-1/2 rounded-t-xl border border-b-0 shadow-lg"
                          : "h-full w-full object-cover object-top",
                      )}
                    />
                  </div>
                </div>
                <ScreenNotes screen={s} className="px-2 pt-5 text-[#13201c] lg:hidden" />
              </figure>
            </TabsPrimitive.Content>
          ))}
        </TabsPrimitive.Root>

        <dl className="mt-8 grid gap-x-6 gap-y-4 border-t border-deep-foreground/20 pt-6 sm:mt-12 sm:grid-cols-2 sm:gap-y-5 lg:grid-cols-5">
          {SPECS.map((s) => (
            <div key={s.label} className="max-sm:grid max-sm:grid-cols-[6.5rem_minmax(0,1fr)] max-sm:gap-3">
              <dt className="text-sm font-semibold">{s.label}</dt>
              <dd className="text-sm text-pretty text-deep-foreground/70 sm:mt-1">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
