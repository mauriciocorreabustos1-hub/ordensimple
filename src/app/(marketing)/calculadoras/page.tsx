import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { Container, CtaSection, PageHero } from "@/components/landing/sections"
import { OtherCalculators } from "@/components/landing/calculator-page"

export const metadata: Metadata = {
  title: "Calculadoras gratis para emprendedores y pymes",
  description:
    "Calculadoras gratis para tu negocio: precio de venta, punto de equilibrio, meta de ganancia, IVA y comisión de tarjetas. En palabras simples.",
  alternates: { canonical: "/calculadoras" },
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
      <Container className="max-w-5xl space-y-10 pb-16">
        <OtherCalculators />
        <div className="grid gap-8 text-pretty md:grid-cols-2">
          <section className="space-y-2">
            <h2 className="text-xl font-semibold tracking-tight">¿Cuál necesito?</h2>
            <ul className="space-y-2 text-foreground/85 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1">
              <li>
                <strong>Vas a poner precio a un producto:</strong> precio de venta. Te dice a cuánto venderlo para ganar el margen que quieres, sin el error de
                sumarle el porcentaje al costo.
              </li>
              <li>
                <strong>Quieres saber si el negocio se paga solo:</strong> punto de equilibrio. Cuánto vender al mes y al día para cubrir arriendo, sueldos y
                cuentas.
              </li>
              <li>
                <strong>Tienes una meta de ganancia:</strong> meta de ganancia. Cuánto vender al mes, a la semana y al día para llegar a ella.
              </li>
              <li>
                <strong>Trabajas con boleta o factura:</strong> IVA. Quita o agrega el 19 % con la fórmula correcta.
              </li>
              <li>
                <strong>Te pagan con tarjeta:</strong> comisión de tarjetas. Cuánto te descuenta la máquina y cuánto te llega.
              </li>
            </ul>
          </section>
          <section className="space-y-2">
            <h2 className="text-xl font-semibold tracking-tight">Cómo están hechas</h2>
            <p className="text-foreground/85">
              Cada calculadora trae la fórmula, ejemplos en pesos chilenos y respuestas a las dudas más comunes, para que entiendas el resultado y no solo lo
              copies. No necesitas crear una cuenta ni dejar tus datos: los números que escribes no se guardan.
            </p>
            <p className="text-foreground/85">
              Si quieres que estas cuentas se hagan solas con tus ventas, gastos y productos reales, OrdenSimple las calcula cada día en el celular.
            </p>
          </section>
        </div>
      </Container>
      <CtaSection
        title="¿Y si las calculadoras usaran tus números reales?"
        text="En OrdenSimple se llenan solas con tus ventas, gastos y productos. Gratis para empezar."
      />
    </>
  )
}
