import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { CtaSection, PageHero, Section } from "@/components/landing/sections"
import { InstallGuide } from "@/components/landing/install-guide"

export const metadata: Metadata = {
  title: "Cómo instalar la app en iPhone o Android",
  description:
    "OrdenSimple no está en App Store ni Google Play, pero puedes agregarla a la pantalla de inicio de tu iPhone o Android y usarla como una app.",
  alternates: { canonical: "/instalar" },
}

export default function InstallPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Instalar en tu celular", path: "/instalar" }]} />
      <PageHero
        eyebrow=""
        title="Tenla en tu celular, como una app"
        description="No está en App Store ni Google Play. Agrégala a tu pantalla de inicio en 4 pasos y ábrela como una app."
      />
      <Section className="border-t-0">
        <InstallGuide />
      </Section>
      <CtaSection title="¿Todavía no tienes cuenta?" text="Créala gratis y después agrégala a tu celular." />
    </>
  )
}
