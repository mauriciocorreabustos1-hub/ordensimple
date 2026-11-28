import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { Container, CtaSection, PageHero } from "@/components/landing/sections"
import { RUBROS } from "@/lib/rubros"

export const metadata: Metadata = {
  title: "OrdenSimple para cada tipo de negocio",
  description: "Almacenes, restaurantes, peluquerías, ferreterías, emprendimientos y ventas por WhatsApp: mira lo que hace OrdenSimple por tu rubro.",
  alternates: { canonical: "/rubros" },
}

const ITEMS = [
  ...RUBROS.map((r) => ({ href: `/rubros/${r.slug}`, name: r.name, text: r.lead })),
  { href: "/restaurantes", name: "Restaurantes y cafés", text: "Comandas por mesa desde el celular, pantalla para la cocina y cobro que queda como venta." },
]

export default function RubrosPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Rubros", path: "/rubros" }]} />
      <PageHero eyebrow="Por rubro" title="Hecho para tu tipo de negocio" description="Cada negocio trabaja distinto. Elige el tuyo y mira lo que más te sirve." />
      <Container className="max-w-4xl pb-16">
        <ul className="grid gap-3 sm:grid-cols-2">
          {ITEMS.map((it) => (
            <li key={it.href}>
              <Link href={it.href} className="group flex h-full flex-col gap-2 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/40">
                <span className="flex items-center justify-between gap-2 font-semibold group-hover:text-primary">
                  {it.name}
                  <ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
                </span>
                <span className="text-sm text-pretty text-muted-foreground">{it.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
      <CtaSection />
    </>
  )
}
