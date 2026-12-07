import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { Container, CtaSection, PageHero } from "@/components/landing/sections"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { CALCULATORS } from "@/components/landing/calculator-page"

export const metadata: Metadata = {
  title: "Calculadoras gratis para emprendedores y pymes",
  description:
    "Calculadoras gratis para tu negocio: precio de venta, punto de equilibrio, meta de ganancia, IVA y comisión de tarjetas. En palabras simples.",
  alternates: { canonical: "/calculadoras" },
}

// La situación de cada uno, para elegir la calculadora sin saber su nombre.
const SITUATION: Record<string, string> = {
  "/calculadoras/precio-de-venta": "Vas a poner precio a un producto",
  "/calculadoras/punto-de-equilibrio": "Quieres saber si el negocio se paga solo",
  "/calculadoras/meta-de-ganancia": "Tienes una meta de ganancia",
  "/calculadoras/iva": "Trabajas con boleta o factura",
  "/calculadoras/comision-tarjetas": "Te pagan con tarjeta",
}

export default function CalculatorsPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Calculadoras", path: "/calculadoras" }]} />
      <PageHero
        eyebrow="Gratis, sin crear cuenta"
        title="Calculadoras para tu negocio"
        description="Pon tus números y obtén la respuesta de inmediato, explicada en palabras simples."
      />
      <Container className="pt-14 pb-20">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-16">
          <section aria-labelledby="cual-necesito">
            <h2 id="cual-necesito" className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              ¿Cuál necesito?
            </h2>
            <ul className="mt-8 border-t">
              {CALCULATORS.map((c) => (
                <li key={c.href} className="border-b">
                  <Link href={c.href} className="group grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                    <span className="row-span-2 flex size-11 items-center justify-center rounded-lg border bg-card text-primary sm:row-span-1">
                      <c.icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm text-muted-foreground">{SITUATION[c.href]}</span>
                      <span className="block font-display text-xl font-semibold group-hover:text-primary">{c.title}</span>
                      <span className="mt-1 block text-[15px] text-pretty text-foreground/80">{c.description}</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-sm font-medium text-primary sm:justify-end">
                      Calcular
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <aside className="space-y-3 text-pretty lg:pt-2">
            <h2 className="text-lg font-semibold tracking-tight">Cómo están hechas</h2>
            <p className="text-[15px] text-foreground/80">
              Cada calculadora trae la fórmula, ejemplos en pesos chilenos y respuestas a las dudas más comunes, para que entiendas el resultado y no solo lo
              copies. No necesitas crear una cuenta ni dejar tus datos: los números que escribes no se guardan.
            </p>
            <p className="text-[15px] text-foreground/80">
              Si quieres que estas cuentas se hagan solas con tus ventas, gastos y productos reales, OrdenSimple las calcula cada día en el celular.
            </p>
          </aside>
        </div>
      </Container>
      <CtaSection
        title="¿Y si las calculadoras usaran tus números reales?"
        text="En OrdenSimple se llenan solas con tus ventas, gastos y productos. Gratis para empezar."
      />
    </>
  )
}
