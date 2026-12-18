import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { Container, CtaSection, PageHero } from "@/components/landing/sections"
import { RUBROS } from "@/lib/rubros"

export const metadata: Metadata = {
  title: "Sistema de ventas para cada tipo de negocio",
  description: "Almacenes, botillerías, restaurantes, tiendas de ropa, peluquerías, ferreterías y más: mira qué hace OrdenSimple en tu rubro y qué incluye cada plan.",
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
      {/* Cada rubro es una carpeta del archivador: la pestaña lleva el nombre. */}
      <Container className="pt-14 pb-20">
        <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map((it, i) => (
            <li key={it.href}>
              <Link href={it.href} className="group block focus-visible:outline-none">
                <span
                  className="relative z-10 -mb-px inline-block rounded-t-lg border border-b-0 bg-card px-4 pt-2 pb-2.5 font-display text-[15px] font-semibold transition-colors group-hover:text-primary group-focus-visible:ring-2 group-focus-visible:ring-ring"
                  style={{ marginLeft: `${(i % 3) * 18}%` }}
                >
                  {it.name}
                </span>
                <span className="flex min-h-36 flex-col justify-between gap-4 rounded-b-xl rounded-tr-xl border bg-card p-5 shadow-[0_18px_30px_-26px_rgb(0_40_30/0.35)] transition-[border-color,translate] group-hover:-translate-y-0.5 group-hover:border-primary/40">
                  <span className="text-[15px] text-pretty text-muted-foreground">{it.text}</span>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
                    Ver lo que te sirve
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
      <CtaSection />
    </>
  )
}
