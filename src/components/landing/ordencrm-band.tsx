import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LogoMark } from "@/components/app/logo"

const CRM_URL = "https://www.ordencrm.cl/?utm_source=ordensimple&utm_medium=referral&utm_campaign=portada"

// Ejemplo de embudo: cotizaciones y ventas de OrdenSimple ya ubicadas en su etapa de OrdenCRM.
const STAGES = [
  { stage: "Propuesta", deals: [{ who: "Constructora Andes", what: "COT-18", amount: "$842.000" }] },
  { stage: "Negociación", deals: [{ who: "Café Nativo", what: "COT-15", amount: "$356.900" }] },
  {
    stage: "Ganado",
    deals: [
      { who: "Juan Pérez", what: "Venta", amount: "$48.500" },
      { who: "Taller Ruiz", what: "COT-12", amount: "$1.210.000" },
    ],
  },
]

/** Portada: OrdenSimple se conecta con OrdenCRM. Una ficha de archivador con el embudo de ejemplo. */
export function OrdenCrmBand() {
  return (
    <section aria-labelledby="ordencrm-titulo" className="border-t">
      <div className="mx-auto grid max-w-6xl items-center gap-9 px-4 py-12 sm:gap-12 sm:px-6 sm:py-16 md:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6 lg:order-2">
          <div className="max-w-2xl space-y-3">
            <h2 id="ordencrm-titulo" className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[3.25rem] sm:leading-[1.04]">
              Vende en OrdenSimple, haz seguimiento en OrdenCRM
            </h2>
            <p className="text-pretty sm:text-lg text-muted-foreground">
              Conecta OrdenCRM, el CRM de nuestro equipo, y tus clientes, ventas y cotizaciones pasan solos. Ves a quién llamar, qué negocios están en curso y
              cuánto vas a cerrar, sin copiar datos a mano.
            </p>
          </div>
          <ul data-stagger className="grid gap-x-8 gap-y-4 max-sm:hidden sm:grid-cols-2">
            {[
              { title: "Sin planillas", text: "OrdenCRM trae tus clientes, ventas, cotizaciones y productos; con los avisos activos, cada venta y cliente nuevo llegan al instante." },
              { title: "El embudo se mueve solo", text: "Cuando tu cliente acepta o rechaza una cotización, el negocio cambia de etapa." },
              { title: "Tus datos, seguros", text: "OrdenCRM solo lee: no puede cambiar ni borrar nada en OrdenSimple." },
              { title: "Se conecta en minutos", text: "Creas una clave en Configuración y la pegas en OrdenCRM." },
            ].map((f) => (
              <li key={f.title} className="border-t border-foreground/15 pt-3">
                <p className="font-semibold">{f.title}</p>
                <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{f.text}</p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button size="lg" className="h-12 px-6 max-sm:flex-1 max-sm:px-3" asChild>
              <Link href="/ordencrm">Ver cómo se conecta</Link>
            </Button>
            <Button size="lg" variant="outline" className="h-12 bg-card px-6 max-sm:flex-1 max-sm:px-3" asChild>
              <a href={CRM_URL} target="_blank" rel="noopener">
                Conocer OrdenCRM
                <ArrowUpRight aria-hidden />
              </a>
            </Button>
          </div>
        </div>

        {/* La ficha: dos hojas abrochadas, la de OrdenSimple arriba y el embudo de OrdenCRM abajo. */}
        <div data-tilt aria-hidden className="relative mx-auto w-full max-w-md lg:order-1">
          <div className="absolute -top-3 left-1/2 z-10 h-5 w-14 -translate-x-1/2 rounded-sm bg-foreground/15" />
          <div className="rotate-[-1.5deg] rounded-2xl border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-dashed pb-3">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <LogoMark className="size-6" />
                <span className="text-muted-foreground">pasa a</span>
                {/* eslint-disable-next-line @next/next/no-img-element -- SVG pequeño y fijo */}
                <img loading="lazy" src="/brand/ordencrm/ordencrm-isotipo.svg" alt="" width={24} height={24} className="size-6" />
                OrdenCRM
              </span>
              <span className="font-mono text-xs text-muted-foreground">sincronizado</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {STAGES.map((s) => (
                <div key={s.stage} className="space-y-2">
                  <p className="text-xs font-semibold">{s.stage}</p>
                  {s.deals.map((d) => (
                    <div key={d.who} className="space-y-1 rounded-lg border bg-background p-2">
                      <p className="truncate text-[11px] font-medium">{d.who}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{d.what}</p>
                      <p className="tabular text-[11px] font-semibold">{d.amount}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-4 rounded-lg bg-[#FFC400]/15 px-3 py-2 text-[11px]">
              <span className="font-semibold">Café Nativo</span> aceptó la COT-15: pasó a Negociación.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
