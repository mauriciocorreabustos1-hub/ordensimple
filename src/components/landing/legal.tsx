import * as React from "react"
import { Container } from "@/components/landing/sections"

type SectionInfo = { n: number; title: string; id: string }

const sectionId = (n: number, id?: string) => id ?? `seccion-${n}`

/** Las secciones numeradas del documento, para armar el índice (solo las que son hijas directas). */
function sectionsOf(children: React.ReactNode): SectionInfo[] {
  const out: SectionInfo[] = []
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child) || child.type !== LegalSection) return
    const p = child.props as { n: number; title: string; id?: string }
    out.push({ n: p.n, title: p.title, id: sectionId(p.n, p.id) })
  })
  return out
}

/** Estructura común para documentos legales: hoja de cuaderno con título y fecha, índice fijo y secciones numeradas. */
export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string
  updated: string
  intro: React.ReactNode
  children: React.ReactNode
}) {
  const sections = sectionsOf(children)
  return (
    <>
      <header className="ruled-page border-b">
        <Container className="pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)]">
          <div className="max-w-3xl space-y-[var(--line)] pl-5 sm:pl-8">
            <h1 className="font-display text-[2.25rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[56px]">{title}</h1>
            <p className="inline-block -rotate-1 rounded-sm border border-primary/40 px-2 font-mono text-xs leading-6 text-primary">
              Última actualización: {updated}
            </p>
            <div className="max-w-2xl text-pretty text-foreground/80 leading-[var(--line)]">{intro}</div>
          </div>
        </Container>
      </header>
      <Container className="py-12 md:py-16 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
        {sections.length > 2 ? (
          <aside className="hidden lg:block">
            <nav aria-label="Contenido del documento" className="sticky top-24 text-sm">
              <p className="mb-3 font-semibold">En este documento</p>
              <ol className="space-y-2 border-l">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="-ml-px block border-l border-transparent pl-3 text-muted-foreground transition-colors hover:border-primary hover:text-foreground">
                      <span className="tabular mr-1.5 font-mono text-xs">{s.n}.</span>
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>
        ) : null}
        <div className="max-w-3xl space-y-12">{children}</div>
      </Container>
    </>
  )
}

export function LegalSection({ n, title, id, children }: { n: number; title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={sectionId(n, id)} className="scroll-mt-24 space-y-3 border-t pt-6">
      <h2 className="flex items-baseline gap-3 text-xl font-semibold tracking-tight">
        <span className="tabular font-mono text-sm font-medium text-primary">{String(n).padStart(2, "0")}</span>
        {title}
      </h2>
      <div className="space-y-3 leading-relaxed text-foreground/85 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  )
}
