import Link from "next/link"
import { DateRangeFilter } from "@/components/app/date-range-filter"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { ADMIN_TZ, type AdminRange } from "@/lib/admin-range"
import { ADMIN_SECTIONS, type AdminSectionId } from "@/lib/admin-sections"
import { formatNumber } from "@/lib/currency"

export type AdminParams = Record<string, string | string[] | undefined>

/** La hoja de cada vista: título, período si corresponde y contenido. */
export function AdminView({ id, range, children }: { id: AdminSectionId; range?: AdminRange; children: React.ReactNode }) {
  const s = ADMIN_SECTIONS[id]
  return (
    <div className="space-y-8">
      <PageHeader title={s.title} description={s.description} />
      {range ? <DateRangeFilter desde={range.desde} hasta={range.hasta} timezone={ADMIN_TZ} lastDays={[7, 30, 90]} /> : null}
      {children}
    </div>
  )
}

export function Block({ id, title, description, actions, children }: { id?: string; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? <p className="max-w-2xl text-sm text-pretty text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

/** Página pedida en la dirección (?pagina=3), siempre 1 o más. */
export const pageParam = (value: string | string[] | undefined) => {
  const n = typeof value === "string" ? Math.trunc(Number(value)) : 1
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/** Anterior y siguiente, conservando los filtros de la dirección. `name` permite dos listas con páginas en una vista. */
export function Pager({ path, params, page, pages, total, name = "pagina", hash = "" }: { path: string; params: AdminParams; page: number; pages: number; total: number; name?: string; hash?: string }) {
  if (pages <= 1) return null
  const href = (p: number) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v && k !== name) q.set(k, v)
    if (p > 1) q.set(name, String(p))
    return `${path}${q.size ? `?${q}` : ""}${hash}`
  }
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center justify-center gap-3 text-sm">
      {page > 1 ? (
        <Button variant="outline" size="sm" asChild>
          <Link href={href(Math.min(page - 1, pages))} prefetch={false}>Anterior</Link>
        </Button>
      ) : null}
      <span className="text-muted-foreground">
        Página {formatNumber(page)} de {formatNumber(pages)} ({formatNumber(total)} en total)
      </span>
      {page < pages ? (
        <Button variant="outline" size="sm" asChild>
          <Link href={href(page + 1)} prefetch={false}>Siguiente</Link>
        </Button>
      ) : null}
    </nav>
  )
}

/** Qué cifra se está mirando, cuando la lista se abrió desde un indicador. */
export const ActiveFilter = ({ clear, children }: { clear: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
    <p>{children}</p>
    <Link href={clear} prefetch={false} className="font-medium text-primary hover:underline">
      Ver todos
    </Link>
  </div>
)

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{children}</p>
