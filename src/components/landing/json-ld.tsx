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

export function Breadcrumbs({ items }: { items: { name: string; path: string }[] }) {
  return <JsonLd data={breadcrumbs(items)} />
}
