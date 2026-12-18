import type { Metadata } from "next"
import { AdminView, pageParam, Pager } from "@/components/admin/admin-view"
import { SupportAdmin, type AdminTicket } from "@/components/admin/support-admin"
import { ADMIN_TZ } from "@/lib/admin-range"
import { formatDateTime } from "@/lib/dates"
import { maskEmail } from "@/lib/mask"
import { topicLabel } from "@/lib/support"
import { requireAdmin } from "@/server/admin"
import { listTickets } from "@/server/queries/control"

export const metadata: Metadata = { title: "Soporte" }

export default async function SupportPage({ searchParams }: PageProps<"/admin/soporte">) {
  await requireAdmin()
  const params = await searchParams
  const page = pageParam(params.pagina)
  const tickets = await listTickets(page)
  const ticketRow = (t: (typeof tickets.open)[number]): AdminTicket => ({
    id: t.id,
    subject: t.subject,
    topic: topicLabel(t.topic),
    status: t.status,
    at: formatDateTime(t.lastMessageAt, ADMIN_TZ),
    business: t.business.name,
    user: t.user && { ...t.user, email: maskEmail(t.user.email) },
    messages: t.messages.map((m) => ({ id: m.id, body: m.body, author: m.authorName, fromTeam: m.fromTeam, at: formatDateTime(m.createdAt, ADMIN_TZ) })),
  })

  return (
    <AdminView id="soporte">
      <SupportAdmin open={tickets.open.map(ticketRow)} rest={tickets.rest.map(ticketRow)} />
      <Pager path="/admin/soporte" params={params} page={page} pages={tickets.pages} total={tickets.total} />
    </AdminView>
  )
}
