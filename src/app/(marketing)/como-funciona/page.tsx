import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { DashboardPreview } from "@/components/landing/dashboard-preview"
import { TRANSLATIONS } from "@/components/landing/content"
import { CtaSection, PageHero, Section, SectionTitle, StepsGrid } from "@/components/landing/sections"
import { DayScrollStory } from "@/components/landing/day-scroll-story"

export const metadata: Metadata = {
  title: "Cómo funciona: anota ventas desde el celular",
  description: "Empieza en 2 minutos: crea tu cuenta gratis, cuéntanos de tu negocio y anota tus ventas y gastos desde el celular. Así es un día con OrdenSimple.",
  alternates: { canonical: "/como-funciona" },
}

const DAY = [
  {
    time: "08:30",
    title: "En la mañana",
    text: "Abres OrdenSimple y ves cómo te fue ayer y si tu negocio va bien este mes.",
  },
  {
    time: "13:00",
    title: "Durante el día",
    text: "Cada vez que vendes, tocas el botón verde y anotas el monto. Si pagas algo, lo registras como gasto.",
  },
  {
    time: "21:00",
    title: "Al cerrar",
    text: "Miras cuánto vendiste, cuánto gastaste y cuánto te quedó hoy. Sin cuadrar planillas.",
  },
]

export default function HowItWorksPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Cómo funciona", path: "/como-funciona" }]} />
      <PageHero
        eyebrow="Cómo funciona"
        title="Empieza en 2 minutos, sin saber de contabilidad"
        description="OrdenSimple está pensado para usarse detrás del mostrador: rápido, desde el celular y con palabras que todos entienden."
      />

      <DayScrollStory />

      <Section muted>
        <SectionTitle title="De cero a ordenado, con cronómetro" description="Esto es lo que toma empezar, minuto a minuto." />
        <div className="mt-12">
          <StepsGrid detailed />
        </div>
      </Section>

      <Section>
        <SectionTitle eyebrow="Tu día con OrdenSimple" title="Menos de un minuto al día" />
        <ul className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
          {DAY.map((d) => (
            <li key={d.title} className="space-y-2 border-t border-foreground/80 pt-4">
              <span className="tabular inline-block rounded-md bg-accent px-2 py-0.5 text-sm font-semibold text-accent-foreground">{d.time}</span>
              <p className="text-lg font-semibold">{d.title}</p>
              <p className="text-pretty text-muted-foreground">{d.text}</p>
            </li>
          ))}
        </ul>
        <div className="mt-14">
          <DashboardPreview />
        </div>
      </Section>

      <Section muted>
        <SectionTitle
          eyebrow="Así te hablamos"
          title="Nada de términos complicados"
          description="Cada número viene con una explicación en lenguaje de todos los días."
        />
        {/* Un glosario de cuaderno: a la izquierda cómo lo dicen los contadores, a la derecha cómo lo decimos aquí. */}
        <div className="mt-12 max-w-4xl overflow-hidden rounded-sm border bg-card">
          <dl className="ml-5 border-l-2 border-primary/50 sm:ml-8">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-4 border-b border-dashed px-4 py-3 text-xs text-muted-foreground sm:gap-8 sm:px-6">
              <span>Lo que dicen otros</span>
              <span>Lo que verás en OrdenSimple</span>
            </div>
            {TRANSLATIONS.map((t) => (
              <div key={t.jargon} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] items-baseline gap-4 border-b px-4 py-4 last:border-b-0 sm:gap-8 sm:px-6">
                <dt className="text-sm text-pretty text-muted-foreground line-through decoration-[#c2410c]/60">{t.jargon}</dt>
                <dd className="font-medium text-pretty">{t.simple}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <CtaSection />
    </>
  )
}
