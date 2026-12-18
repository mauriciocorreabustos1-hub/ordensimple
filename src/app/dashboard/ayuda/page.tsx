import type { Metadata } from "next"
import { SupportDesk } from "@/components/app/support-desk"
import { PageHeader } from "@/components/app/page-header"
import { formatDateTime } from "@/lib/dates"
import { topicLabel } from "@/lib/support"
import { requireBusiness } from "@/server/session"
import { myTickets } from "@/server/support"

export const metadata: Metadata = { title: "Soporte" }

export default async function HelpPage() {
  const ctx = await requireBusiness()
  const tickets = await myTickets(ctx)
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="Soporte" description={`Escríbenos lo que necesites. Te respondemos aquí mismo y te avisamos por correo a ${ctx.user.email}.`} />
      <SupportDesk
        tickets={tickets.map((t) => ({
          id: t.id,
          subject: t.subject,
          topic: topicLabel(t.topic),
          status: t.status,
          at: formatDateTime(t.lastMessageAt, ctx.timezone),
          messages: t.messages.map((m) => ({ id: m.id, body: m.body, author: m.authorName, fromTeam: m.fromTeam, at: formatDateTime(m.createdAt, ctx.timezone) })),
        }))}
      />
    </div>
  )
}
