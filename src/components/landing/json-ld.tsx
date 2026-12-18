import Link from "next/link"
import { getAppUrl } from "@/lib/app-url"

/** Datos estructurados (schema.org) para Google. Se escapa "<" para que nada cierre la etiqueta script. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
}

/** Migas de pan: Inicio, luego cada nivel. El último es la página actual. */
export function breadcrumbs(items: { name: string; path: string }[]) {
  const url = getAppUrl()
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Inicio", path: "" }, ...items].map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: `${url}${it.path}`,
    })),
  }
}

/** Migas de pan a la vista, sobre el título, con sus datos para Google (siempre dicen lo mismo). */
export function Breadcrumbs({ items }: { items: { name: string; path: string }[] }) {
  const trail = [{ name: "Inicio", path: "/" }, ...items]
  return (
    <>
      <JsonLd data={breadcrumbs(items)} />
      <nav aria-label="Dónde estás" className="border-b bg-card">
        <ol className="mx-auto flex max-w-6xl items-center px-4 text-sm text-muted-foreground sm:px-6">
          {trail.map((it, i) => {
            const last = i === trail.length - 1
            return (
              <li key={it.path} className={last ? "min-w-0 truncate" : "flex shrink-0 items-center"}>
                {last ? (
                  <span aria-current="page" className="text-foreground">
                    {it.name}
                  </span>
                ) : (
                  <>
                    <Link href={it.path} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-primary hover:underline">
                      {it.name}
                    </Link>
                    <span aria-hidden className="mx-2 text-muted-foreground/50">
                      /
                    </span>
                  </>
                )}
              </li>
            )
          })}
        </ol>
      </nav>
    </>
  )
}
