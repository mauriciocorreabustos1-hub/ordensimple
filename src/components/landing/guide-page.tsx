import Link from "next/link"
import { ArrowRight, Boxes, Calculator, ListChecks, NotebookPen, PiggyBank, Vault, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Container, CtaSection } from "@/components/landing/sections"
import { getAppUrl } from "@/lib/app-url"
import { SignupLink } from "@/components/landing/signup-link"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { rubrosFor } from "@/lib/rubros"

export const GUIDES = [
  {
    href: "/guias/como-llevar-el-fiado",
    title: "Cómo llevar el fiado sin perder dinero",
    description: "Reglas simples para fiar, anotar y cobrar sin discusiones.",
    icon: NotebookPen,
  },
  {
    href: "/guias/como-hacer-el-cierre-de-caja",
    title: "Cómo hacer el cierre de caja paso a paso",
    description: "La cuenta para saber si falta o sobra dinero al final del día.",
    icon: Vault,
  },
  {
    href: "/guias/como-calcular-la-ganancia-de-tu-negocio",
    title: "Cómo calcular la ganancia de tu negocio",
    description: "Vender mucho no es lo mismo que ganar mucho: aprende a sacar la cuenta.",
    icon: PiggyBank,
  },
  {
    href: "/guias/como-ordenar-mi-negocio",
    title: "Cómo ordenar mi negocio en 7 días",
    description: "Una tarea corta al día: dinero separado, ventas, gastos, stock, deudas y caja.",
    icon: ListChecks,
  },
  {
    href: "/guias/como-controlar-el-inventario",
    title: "Cómo controlar el inventario de tu negocio",
    description: "Stock mínimo, conteos, mermas y vencimientos: que no falte lo que se vende ni sobre lo que no.",
    icon: Boxes,
  },
  {
    href: "/guias/como-separar-el-dinero-del-negocio",
    title: "Cómo separar el dinero del negocio y el personal",
    description: "Págate un sueldo y anota cada retiro para saber cuánto gana de verdad tu negocio.",
    icon: Wallet,
  },
] as const

export function GuideList({ current }: { current?: string }) {
  const items = GUIDES.filter((g) => g.href !== current)
  // Índice de cuaderno: una guía por renglón, el título manda.
  return (
    <ul className="border-t">
      {items.map((g) => (
        <li key={g.href} className="border-b">
          <Link href={g.href} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 py-5">
            <g.icon className="mt-1 size-5 text-primary" aria-hidden />
            <span className="min-w-0">
              <span className="block font-display text-lg font-semibold text-pretty group-hover:text-primary sm:text-xl">{g.title}</span>
              <span className="mt-1 block text-[15px] text-pretty text-muted-foreground">{g.description}</span>
            </span>
            <ArrowRight className="mt-1.5 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Rubros a los que les sirve esta guía o calculadora: lleva del consejo a la página de su tipo de negocio. */
export function RubroLinks({ href }: { href: string }) {
  const rubros = rubrosFor(href)
  if (!rubros.length) return null
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Cómo se hace en tu rubro</h2>
      <ul className="flex flex-wrap gap-2">
        {rubros.map((r) => (
          <li key={r.slug}>
            <Link href={`/rubros/${r.slug}`} className="flex min-h-11 items-center rounded-full border bg-card px-4 text-sm transition-colors hover:border-primary/40 hover:text-primary">
              {r.name}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-[15px] text-muted-foreground">
        ¿Sigues con cuaderno o planilla?{" "}
        <Link href="/ordensimple-vs-excel" className="font-medium text-primary underline-offset-4 hover:underline">
          Compara cuaderno, Excel y OrdenSimple
        </Link>
      </p>
    </section>
  )
}

/** "28 de noviembre de 2026" a "2026-11-28", para los datos estructurados. */
function isoDate(text: string) {
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
  const [day, month, year] = text.split(" de ")
  return `${year}-${String(months.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`
}

/** Página de guía: artículo con secciones, llamado a probar OrdenSimple y otras guías. */
export function GuidePage({
  href,
  title,
  description,
  updated,
  readingMinutes,
  children,
}: {
  href: string
  title: string
  description: string
  updated: string
  readingMinutes: number
  children: React.ReactNode
}) {
  const url = `${getAppUrl()}${href}`
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description,
    inLanguage: "es-CL",
    mainEntityOfPage: url,
    dateModified: isoDate(updated),
    image: `${getAppUrl()}/opengraph-image`,
    author: { "@type": "Organization", name: "OrdenSimple", url: getAppUrl() },
    publisher: {
      "@type": "Organization",
      name: "OrdenSimple",
      logo: { "@type": "ImageObject", url: `${getAppUrl()}/pwa-icon/512` },
      parentOrganization: { "@type": "Organization", "@id": "https://www.orfex.cl/#org", name: "Orfex Group", url: "https://www.orfex.cl" },
    },
  }
  return (
    <>
      <JsonLd data={jsonLd} />
      <Breadcrumbs items={[{ name: "Guías", path: "/guias" }, { name: title, path: href }]} />
      <Container className="max-w-3xl py-14 md:py-20">
        <header className="space-y-4 border-b pb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
          <p className="text-lg text-pretty text-muted-foreground">{description}</p>
          <p className="text-sm text-muted-foreground">
            Actualizado el {updated}. Se lee en {readingMinutes} minutos.
          </p>
        </header>

        <div className="space-y-10 pt-8">{children}</div>

        <div className="mt-12 flex flex-col items-start gap-4 rounded-3xl border bg-primary/5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2 font-semibold">
              <Calculator className="size-5 text-primary" />
              Hazlo en tu celular, sin cuaderno
            </p>
            <p className="text-sm text-muted-foreground">OrdenSimple hace estas cuentas por ti. Gratis para empezar.</p>
          </div>
          <Button asChild size="lg" className="h-11 shrink-0 px-5 max-sm:w-full">
            <SignupLink>
              Crear cuenta gratis
              <ArrowRight />
            </SignupLink>
          </Button>
        </div>

        <div className="mt-12">
          <RubroLinks href={href} />
        </div>

        <section className="mt-12 space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Otras guías</h2>
          <GuideList current={href} />
        </section>
      </Container>
      <CtaSection />
    </>
  )
}
