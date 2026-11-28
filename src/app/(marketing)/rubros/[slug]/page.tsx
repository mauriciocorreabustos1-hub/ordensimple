import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowRight, BookOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { getAppUrl } from "@/lib/app-url"
import { BILLING_ENABLED, PLANS } from "@/lib/plans"
import { formatMoney } from "@/lib/currency"
import { RUBROS, rubroBySlug } from "@/lib/rubros"

export const dynamicParams = false

export function generateStaticParams() {
  return RUBROS.map((r) => ({ slug: r.slug }))
}

export async function generateMetadata({ params }: PageProps<"/rubros/[slug]">): Promise<Metadata> {
  const r = rubroBySlug((await params).slug)
  if (!r) return {}
  return { title: r.metaTitle, description: r.metaDescription, alternates: { canonical: `/rubros/${r.slug}` } }
}

export default async function RubroPage({ params }: PageProps<"/rubros/[slug]">) {
  const r = rubroBySlug((await params).slug)
  if (!r) notFound()
  const price = PLANS.PRO.monthlyPrice
  const hasPro = r.features.some((f) => f.pro)
  const others = RUBROS.filter((x) => x.slug !== r.slug)
  return (
    <>
      <Breadcrumbs items={[{ name: "Rubros", path: "/rubros" }, { name: r.name, path: `/rubros/${r.slug}` }]} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: r.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: r.h1,
          description: r.metaDescription,
          url: `${getAppUrl()}/rubros/${r.slug}`,
          inLanguage: "es-CL",
          about: { "@type": "SoftwareApplication", name: "OrdenSimple", applicationCategory: "BusinessApplication", operatingSystem: "Web, Android, iOS, Windows" },
        }}
      />

      <section className="ruled-page">
        <Container className="pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)]">
          <div className="max-w-3xl space-y-6 pl-5 sm:pl-8">
            <h1 className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[72px]">{r.h1}</h1>
            <p className="max-w-xl text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">{r.lead}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-12 px-6 text-base" asChild>
                <SignupLink>Crear mi cuenta gratis</SignupLink>
              </Button>
              <Button size="lg" variant="outline" className="h-12 bg-card px-6 text-base" asChild>
                <Link href={`/#rubro-${r.finderId}`}>Ver cómo se ve</Link>
              </Button>
            </div>
          </div>
        </Container>
      </section>

      <Section>
        <div className="grid gap-10 md:grid-cols-[17rem_1fr] md:gap-12">
          <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Lo que te complica el día</h2>
          <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {r.pains.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px] text-pretty">
                <span className="mt-[0.6rem] h-px w-3 shrink-0 bg-primary" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section muted>
        <SectionTitle title={`Lo que hace OrdenSimple por tu negocio`} />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {r.features.map((f) => (
            <li key={f.title} className="space-y-2 rounded-2xl border bg-card p-5">
              <h3 className="flex flex-wrap items-center gap-2 font-semibold">
                {f.title}
                {f.pro ? <span className="rounded border border-primary/30 px-1 text-[10px] leading-4 font-semibold text-primary">Pro</span> : null}
              </h3>
              <p className="text-sm text-pretty text-muted-foreground">{f.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-muted-foreground">
          {hasPro
            ? `Lo marcado como Pro es parte del plan Pro${BILLING_ENABLED && price ? ` (${formatMoney(price, "CLP")} al mes, cancelas cuando quieras)` : ""}. Lo demás está en el plan Gratis, que no vence.`
            : "Todo esto está en el plan Gratis, que no vence."}{" "}
          <Link href="/precios" className="font-medium text-primary underline-offset-4 hover:underline">
            Ver los planes
          </Link>
        </p>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionTitle title="Preguntas frecuentes" align="left" />
            <div className="mt-6">
              <FaqList items={r.faq} />
            </div>
          </div>
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
              <BookOpen className="size-5 text-primary" />
              Te puede servir
            </h2>
            <ul className="grid gap-2">
              {r.related.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="group flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-[15px] transition-colors hover:border-primary/40">
                    {l.label}
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                  </Link>
                </li>
              ))}
            </ul>
            <h2 className="pt-4 text-xl font-semibold tracking-tight">Otros rubros</h2>
            <ul className="flex flex-wrap gap-2">
              {[...others.map((o) => ({ href: `/rubros/${o.slug}`, name: o.name })), { href: "/restaurantes", name: "Restaurantes y cafés" }].map((o) => (
                <li key={o.href}>
                  <Link href={o.href} className="inline-block rounded-full border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary/40 hover:text-primary">
                    {o.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <CtaSection title="Ordena tu negocio desde hoy" text="Crea tu cuenta gratis en 2 minutos. No pide tarjeta." />
    </>
  )
}
