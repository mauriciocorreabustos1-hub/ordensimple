import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { FAQ_GROUPS } from "@/components/landing/content"
import { CtaSection, FaqList, PageHero, Section } from "@/components/landing/sections"

export const metadata: Metadata = {
  title: "Preguntas frecuentes: precios, boletas y uso",
  description: "¿Emite boletas? ¿Cuánto cuesta? ¿Funciona en el celular? Respuestas claras sobre los planes, los pagos con tarjeta, el fiado y tus datos en OrdenSimple.",
  alternates: { canonical: "/preguntas-frecuentes" },
}

// Datos estructurados para que Google pueda mostrar las preguntas en los resultados.
const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_GROUPS.flatMap((g) =>
    g.items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  ),
}

export default function FaqPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Preguntas frecuentes", path: "/preguntas-frecuentes" }]} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
      <PageHero
        eyebrow="Preguntas frecuentes"
        title="¿Tienes dudas? Aquí las resolvemos"
        description="Si no encuentras lo que buscas, crea tu cuenta gratis y pruébalo: no necesitas tarjeta."
      />

      <Section muted className="border-t-0">
        <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
          {/* Temas, como pestañas de archivador: saltan a cada grupo. */}
          <nav aria-label="Temas" className="mb-10 lg:mb-0">
            <ul className="flex flex-wrap gap-2 lg:sticky lg:top-24 lg:flex-col lg:gap-1">
              {FAQ_GROUPS.map((g, i) => (
                <li key={g.title}>
                  <a
                    href={`#tema-${i + 1}`}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary lg:rounded-l-none lg:border-y-0 lg:border-r-0 lg:border-l-2 lg:bg-transparent lg:py-1.5 lg:hover:border-l-primary"
                  >
                    {g.title}
                    <span className="tabular font-mono text-xs text-muted-foreground">{g.items.length}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="grid max-w-3xl gap-14">
            {FAQ_GROUPS.map((g, i) => (
              <section key={g.title} id={`tema-${i + 1}`} className="scroll-mt-24 space-y-4">
                <h2 className="font-display text-2xl font-semibold tracking-tight">{g.title}</h2>
                <FaqList items={g.items} />
              </section>
            ))}
          </div>
        </div>
      </Section>
      <CtaSection />
    </>
  )
}
