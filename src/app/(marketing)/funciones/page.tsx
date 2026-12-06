import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Breadcrumbs } from "@/components/landing/json-ld"
import { COMING_SOON, FEATURE_GROUPS, TOOLS, type FeatureGroup } from "@/components/landing/content"
import { CtaSection, FeatureGrid, MoreLink, Section, SectionTitle } from "@/components/landing/sections"
import { LabelsPreview } from "@/components/landing/labels-preview"
import { SignupLink } from "@/components/landing/signup-link"

export const metadata: Metadata = {
  title: "Funciones: ventas, caja, inventario y fiado",
  description:
    "Ventas, gastos, fiado, cierre de caja, inventario, tienda online, agenda y reportes para tu negocio, explicados en palabras simples. Empieza gratis.",
  alternates: { canonical: "/funciones" },
}

// Las funciones agrupadas en cuatro capítulos, como las secciones de un archivador. Los id de cada función se
// mantienen (/funciones#ventas, #productos…) porque otras páginas enlazan directo a ellos.
const CHAPTERS: { id: string; title: string; lead: string; ids: string[]; visual?: "venta" | "caja" | "etiquetas" }[] = [
  {
    id: "vender",
    title: "Vender y cobrar",
    lead: "Anota cada venta en segundos, cobra como te paguen y recibe pedidos, reservas y cotizaciones aceptadas, todo en el mismo lugar.",
    ids: ["ventas", "cobros", "restaurantes", "tienda", "agenda", "cotizaciones", "promociones", "fidelidad"],
    visual: "venta",
  },
  {
    id: "cuenta",
    title: "Saber cuánto ganas",
    lead: "Lo que vendiste, lo que gastaste, lo que te deben y si la caja cuadra, explicado en palabras simples.",
    ids: ["gastos", "fiado", "caja", "panel", "reportes", "herramientas"],
    visual: "caja",
  },
  {
    id: "catalogo",
    title: "Productos e inventario",
    lead: "Tu catálogo con costo y precio, el stock que baja solo, etiquetas con código de barras y el costo real de lo que fabricas.",
    ids: ["productos", "inventario", "recetas", "proveedores"],
    visual: "etiquetas",
  },
  {
    id: "equipo-y-seguridad",
    title: "Clientes, equipo y seguridad",
    lead: "Conoce a quienes te compran, trabaja con tu equipo sin mostrar tus ganancias y recibe avisos de lo importante.",
    ids: ["clientes", "avisos", "equipo", "sucursales", "seguridad"],
  },
]

const byId = new Map(FEATURE_GROUPS.map((g) => [g.id, g]))
const groupsOf = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is FeatureGroup => Boolean(g))
// Las que no quedaron en ningún capítulo (si se agrega una nueva) van al final, para no perderlas.
const placed = new Set(CHAPTERS.flatMap((c) => c.ids))
const leftovers = FEATURE_GROUPS.filter((g) => !placed.has(g.id))

function ChapterVisual({ kind }: { kind: "venta" | "caja" | "etiquetas" }) {
  if (kind === "etiquetas") return <LabelsPreview className="max-w-[28rem]" />
  const shot =
    kind === "venta"
      ? { src: "/producto/venta.jpg", width: 1024, height: 1370, alt: "Registrar venta en OrdenSimple: forma de pago y vuelto calculado", label: "Registrar venta" }
      : { src: "/producto/caja.jpg", width: 1840, height: 1400, alt: "Cierre de caja en OrdenSimple: ventas por medio de pago y cuadre del efectivo", label: "Cierre de caja" }
  return (
    <figure className="overflow-hidden rounded-xl border bg-card shadow-[0_30px_60px_-35px_rgb(0_0_0/0.35)]">
      <div aria-hidden className="flex items-center gap-1.5 border-b bg-muted/60 px-3 py-2">
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="ml-2 font-mono text-[11px] text-muted-foreground">ordensimple.cl · {shot.label}</span>
      </div>
      <div className={kind === "venta" ? "relative aspect-[16/11] overflow-hidden bg-muted/50" : ""}>
        <Image
          src={shot.src}
          width={shot.width}
          height={shot.height}
          alt={shot.alt}
          sizes="(min-width: 1024px) 460px, 100vw"
          className={kind === "venta" ? "absolute bottom-0 left-1/2 w-[58%] -translate-x-1/2 rounded-t-lg border border-b-0 shadow-md" : "h-auto w-full"}
        />
      </div>
    </figure>
  )
}

export default function FeaturesPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Funciones", path: "/funciones" }]} />

      <section className="ruled-page border-b">
        <div className="mx-auto max-w-6xl px-4 pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)] sm:px-6">
          <div className="max-w-3xl space-y-[var(--line)] pl-5 sm:pl-8">
            <h1 className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[72px]">
              Todo tu negocio, ordenado en cuatro partes
            </h1>
            <p className="max-w-2xl text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">
              Vende y cobra, sabe cuánto ganas, controla tus productos y trabaja con tu equipo. Cada función, explicada en palabras simples y con lo que
              incluye cada plan.
            </p>
          </div>
          {/* Los cuatro capítulos, como pestañas de archivador. */}
          <nav aria-label="Capítulos" className="mt-[calc(var(--line)*2)] grid gap-2 pl-5 sm:grid-cols-2 sm:pl-8 lg:grid-cols-4">
            {CHAPTERS.map((c) => (
              <a key={c.id} href={`#${c.id}`} className="group rounded-t-xl border border-b-2 border-b-primary bg-card px-4 pt-3 pb-4 transition-colors hover:bg-accent/60">
                <span className="block font-display text-lg font-semibold group-hover:text-primary">{c.title}</span>
                <span className="block text-sm text-muted-foreground">{groupsOf(c.ids).map((g) => g.title).slice(0, 3).join(", ")} y más</span>
              </a>
            ))}
          </nav>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
        {/* Índice fijo en computador: dónde estás y adónde saltar. */}
        <aside className="hidden lg:block">
          <nav aria-label="Índice de funciones" className="sticky top-24 space-y-5 py-12 text-sm">
            {CHAPTERS.map((c) => (
              <div key={c.id}>
                <a href={`#${c.id}`} className="font-semibold hover:text-primary">
                  {c.title}
                </a>
                <ul className="mt-1.5 space-y-1 border-l pl-3">
                  {groupsOf(c.ids).map((g) => (
                    <li key={g.id}>
                      <a href={`#${g.id}`} className="text-muted-foreground hover:text-foreground">
                        {g.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        <div>
          {CHAPTERS.map((c) => (
            <section key={c.id} id={c.id} aria-labelledby={`${c.id}-titulo`} className="scroll-mt-20 border-b py-14 md:py-20">
              <div className={c.visual ? "grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:gap-10" : ""}>
                <div className="space-y-3">
                  <h2 id={`${c.id}-titulo`} className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[2.75rem] sm:leading-[1.05]">
                    {c.title}
                  </h2>
                  <p className="max-w-xl text-lg text-pretty text-muted-foreground">{c.lead}</p>
                </div>
                {c.visual ? <ChapterVisual kind={c.visual} /> : null}
              </div>

              <div className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-2">
                {groupsOf(c.ids).map((g) => (
                  <article key={g.id} id={g.id} className="scroll-mt-24 border-t-2 border-foreground/80 pt-4">
                    <h3 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
                      <g.icon className="size-5 shrink-0 text-primary" aria-hidden />
                      {g.title}
                    </h3>
                    <p className="mt-1 text-sm text-pretty text-muted-foreground">{g.description}</p>
                    <ul className="mt-4 space-y-2">
                      {g.points.map((p) => (
                        <li key={p} className="flex gap-2.5 text-[15px] text-pretty">
                          <span className="mt-[0.6rem] h-px w-3 shrink-0 bg-primary" aria-hidden />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ))}

          {leftovers.length ? (
            <section className="border-b py-14">
              <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
                {leftovers.map((g) => (
                  <article key={g.id} id={g.id} className="scroll-mt-24 border-t-2 border-foreground/80 pt-4">
                    <h3 className="font-display text-xl font-semibold tracking-tight">{g.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{g.description}</p>
                    <ul className="mt-4 space-y-2">
                      {g.points.map((p) => (
                        <li key={p} className="text-[15px]">
                          {p}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <div className="flex flex-col items-start gap-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-lg text-pretty text-muted-foreground">
              Lo marcado como plan Pro necesita el plan Pro; lo demás está en el plan Gratis.{" "}
              <Link href="/precios" className="font-medium text-primary underline-offset-4 hover:underline">
                Comparar los planes
              </Link>
            </p>
            <Button size="lg" className="h-12 px-6" asChild>
              <SignupLink>Probar gratis</SignupLink>
            </Button>
          </div>
          {COMING_SOON.length ? (
            <p className="pb-12 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Lo que viene:</span>{" "}
              {COMING_SOON.map((f) => `${f.title.toLowerCase()} (${f.text.charAt(0).toLowerCase() + f.text.slice(1).replace(/\.$/, "")})`).join(", ")}.
            </p>
          ) : null}
        </div>
      </div>

      <Section className="border-t-0">
        <SectionTitle title="Calculadoras que responden tus preguntas de todos los días" description="Usan tus números reales para prellenarse, pero nunca cambian tus datos." />
        <div className="mt-12">
          <FeatureGrid items={TOOLS} columns={4} />
        </div>
        <MoreLink href="/calculadoras">Probar las calculadoras gratis</MoreLink>
      </Section>

      <CtaSection title="Pruébalo gratis hoy" text="Crea tu cuenta en menos de un minuto. Sin tarjeta de crédito." />
    </>
  )
}
