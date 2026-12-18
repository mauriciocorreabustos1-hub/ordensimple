import type { Metadata } from "next"
import Link from "next/link"
import { AdminView, pageParam, Pager } from "@/components/admin/admin-view"
import { AuditList } from "@/components/admin/control-panels"
import { Button } from "@/components/ui/button"
import { adminRange } from "@/lib/admin-range"
import { requireAdmin } from "@/server/admin"
import { listAudit } from "@/server/queries/control"

export const metadata: Metadata = { title: "Registro de cambios" }

export default async function AuditPage({ searchParams }: PageProps<"/admin/registro">) {
  await requireAdmin()
  const params = await searchParams
  const range = adminRange(params)
  const actor = typeof params.persona === "string" ? params.persona.slice(0, 200) : undefined
  const page = pageParam(params.pagina)
  const audit = await listAudit({ range, actor, page })
  const href = (a?: string) => `/admin/registro?${new URLSearchParams({ desde: range.desde, hasta: range.hasta, ...(a ? { persona: a } : {}) })}`
  return (
    <AdminView id="registro" range={range}>
      <div className="space-y-4">
        {audit.actors.length > 1 || actor ? (
          <div className="flex flex-wrap gap-2">
            {[{ actor: undefined, count: 0 }, ...audit.actors].map((a) => (
              <Button key={a.actor ?? "todos"} size="sm" variant={a.actor === actor ? "default" : "outline"} className="rounded-full" asChild>
                <Link href={href(a.actor)} prefetch={false} aria-current={a.actor === actor ? "true" : undefined}>
                  {a.actor ? `${a.actor} (${a.count})` : "Todos"}
                </Link>
              </Button>
            ))}
          </div>
        ) : null}
        <AuditList rows={audit.rows} />
        <Pager path="/admin/registro" params={params} page={page} pages={audit.pages} total={audit.total} />
      </div>
    </AdminView>
  )
}
