import { getAppUrl } from "@/lib/app-url"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import Link from "next/link"
import { ArrowRight, Calculator, CreditCard, Receipt, Scale, Tag, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Container, CtaSection, FaqList, PageHero } from "@/components/landing/sections"
import { cn } from "@/lib/utils"
import { SignupLink } from "@/components/landing/signup-link"
import { RubroLinks } from "@/components/landing/guide-page"

export const CALCULATORS = [
  {
    href: "/calculadoras/precio-de-venta",
    title: "Precio de venta",
    description: "¿A cuánto vender para ganar lo que quieres? Con el margen bien calculado.",
    icon: Tag,
  },
  {
    href: "/calculadoras/punto-de-equilibrio",
    title: "Punto de equilibrio",
    description: "¿Cuánto tienes que vender al mes y al día para no perder dinero?",
    icon: Scale,
  },
  {
    href: "/calculadoras/meta-de-ganancia",
    title: "Meta de ganancia",
    description: "Si quieres ganar cierto monto al mes, ¿cuánto tienes que vender?",
    icon: Target,
  },
  {
    href: "/calculadoras/iva",
    title: "IVA",
    description: "Quita o agrega el 19 % de IVA con la fórmula correcta.",
    icon: Receipt,
  },
  {
    href: "/calculadoras/comision-tarjetas",
    title: "Comisión de tarjetas",
    description: "¿Cuánto te descuenta la máquina en cada pago y cuánto te llega?",
    icon: CreditCard,
  },
] as const

/** Bloque de explicación con título (lo que leen las personas y Google bajo la calculadora). */
export function GuideSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3 leading-relaxed text-foreground/85 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:text-foreground [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  )
}

/** Recuadro con una fórmula o un ejemplo con números. */
export function Formula({ children }: { children: React.ReactNode }) {
  return <div className="tabular rounded-2xl border bg-muted/40 px-5 py-4 font-medium text-foreground">{children}</div>
}

export function OtherCalculators({ current }: { current?: string }) {
  const others = CALCULATORS.filter((c) => c.href !== current)
  // Índice como el de una boleta: la pregunta a la izquierda, puntos y el nombre de la calculadora a la derecha.
  return (
    <ul className="border-t">
      {others.map((c) => (
        <li key={c.href} className="border-b">
          <Link href={c.href} className="group flex items-center gap-3 py-3.5 sm:gap-4">
            <c.icon className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 text-[15px] text-pretty text-muted-foreground group-hover:text-foreground sm:flex-none">{c.description}</span>
            <span aria-hidden className="hidden min-w-6 flex-1 translate-y-1 border-b-2 border-dotted border-foreground/20 sm:block" />
            <span className="flex shrink-0 items-center gap-1.5 font-semibold whitespace-nowrap group-hover:text-primary">
              {c.title}
              <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Página pública de una calculadora: herramienta arriba, explicación abajo y llamado a crear cuenta. */
export function CalculatorPage({
  current,
  title,
  description,
  calculator,
  answer,
  examples,
  faq,
  updated,
  children,
}: {
  current: string
  title: string
  description: string
  calculator: React.ReactNode
  /** Respuesta corta y directa (la que citan los buscadores con IA), arriba de la calculadora. */
  answer?: React.ReactNode
  /** Tabla de ejemplos ya calculados. */
  examples?: { caption: string; head: string[]; rows: string[][]; note?: string }
  /** Preguntas frecuentes (con datos estructurados FAQPage). */
  faq?: { q: string; a: string }[]
  /** Fecha de la última revisión del contenido (AAAA-MM-DD): se muestra y va en los datos estructurados. */
  updated?: string
  children: React.ReactNode
}) {
  const url = `${getAppUrl()}${current}`
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: title,
          description,
          url,
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
          inLanguage: "es-CL",
          isAccessibleForFree: true,
          ...(updated ? { dateModified: updated } : {}),
          author: { "@type": "Organization", name: "Equipo de OrdenSimple", url: getAppUrl() },
          offers: { "@type": "Offer", price: "0", priceCurrency: "CLP" },
          publisher: { "@type": "Organization", name: "OrdenSimple", url: getAppUrl() },
        }}
      />
      <Breadcrumbs items={[{ name: "Calculadoras", path: "/calculadoras" }, { name: title, path: current }]} />
      {faq?.length ? (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          }}
        />
      ) : null}
      <PageHero eyebrow="Calculadora gratis" title={title} description={description} />
      {answer ? (
        <Container className="max-w-3xl pb-8">
          <div className="rounded-2xl border-l-4 border-primary bg-primary/5 p-5 text-pretty">
            <p className="mb-1 text-sm font-semibold text-primary">En resumen</p>
            <div className="space-y-2 leading-relaxed">{answer}</div>
          </div>
          {updated ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Revisado el{" "}
              <time dateTime={updated}>
                {new Date(`${updated}T12:00:00Z`).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
              </time>{" "}
              por el equipo de OrdenSimple.
            </p>
          ) : null}
        </Container>
      ) : null}
      <Container className="pb-12">{calculator}</Container>

      <Container className="max-w-3xl space-y-10 pb-16">
        {children}

        {examples ? (
          <section className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">{examples.caption}</h2>
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    {examples.head.map((h) => (
                      <th key={h} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {examples.rows.map((r) => (
                    <tr key={r.join("|")}>
                      {r.map((cell, i) => (
                        <td key={i} className={cn("px-4 py-2.5 whitespace-nowrap", i === r.length - 1 ? "tabular font-semibold" : "tabular")}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {examples.note ? <p className="text-sm text-muted-foreground">{examples.note}</p> : null}
          </section>
        ) : null}

        {faq?.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Preguntas frecuentes</h2>
            <FaqList items={faq} />
          </section>
        ) : null}

        <div className="flex flex-col items-start gap-4 rounded-3xl border bg-primary/5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2 font-semibold">
              <Calculator className="size-5 text-primary" />
              Hazlo con los números reales de tu negocio
            </p>
            <p className="text-sm text-muted-foreground">
              En OrdenSimple las calculadoras usan tus ventas, gastos y productos. Gratis para empezar.
            </p>
          </div>
          <Button asChild size="lg" className="h-11 shrink-0 px-5 max-sm:w-full">
            <SignupLink>
              Crear cuenta gratis
              <ArrowRight />
            </SignupLink>
          </Button>
        </div>

        <RubroLinks href={current} />

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Otras calculadoras</h2>
          <OtherCalculators current={current} />
        </section>
      </Container>

      <CtaSection />
    </>
  )
}
