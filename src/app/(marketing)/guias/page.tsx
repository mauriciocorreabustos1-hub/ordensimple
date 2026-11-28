import { SocialSection } from "@/components/landing/social-section"
import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { Container, CtaSection, PageHero } from "@/components/landing/sections"
import { GuideList } from "@/components/landing/guide-page"
import { OtherCalculators } from "@/components/landing/calculator-page"

export const metadata: Metadata = {
  title: "Guías para tu negocio",
  description:
    "Guías prácticas para emprendedores y pymes: fiado, cierre de caja, ganancia, inventario y cómo separar el dinero del negocio, con ejemplos en pesos.",
  alternates: { canonical: "/guias" },
}

export default function GuidesPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Guías", path: "/guias" }]} />
      <PageHero
        eyebrow="Guías gratis"
        title="Aprende a ordenar tu negocio"
        description="Explicaciones cortas, con ejemplos en pesos chilenos y sin palabras difíciles."
      />
      <Container className="max-w-3xl space-y-12 pb-16">
        <div className="space-y-3 pt-6 text-pretty text-foreground/85 sm:text-lg">
          <p>
            Llevar un negocio no debería requerir saber de contabilidad. Estas guías explican, con ejemplos reales de almacenes,
            cafés y emprendimientos, las cuentas que más dudas generan: cuánto te deben, si cuadra la caja, cuánto ganas de verdad
            y qué tienes en la bodega.
          </p>
          <p>Cada una se lee en menos de 5 minutos y trae la fórmula para que la apliques hoy, con cuaderno o con OrdenSimple.</p>
        </div>
        <GuideList />
        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Calculadoras gratis</h2>
          <OtherCalculators />
        </section>
      </Container>
      <SocialSection />
      <CtaSection />
    </>
  )
}
