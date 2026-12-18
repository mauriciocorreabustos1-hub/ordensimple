import type { Metadata } from "next"
import { AdminView } from "@/components/admin/admin-view"
import { AnnouncementsAdmin, type AnnouncementRow } from "@/components/admin/announcements-admin"
import { ADMIN_TZ } from "@/lib/admin-range"
import { formatDateTime } from "@/lib/dates"
import { ANNOUNCEMENT_ACTIVITY, ANNOUNCEMENT_PLANS, type AnnouncementActivity, type AnnouncementPlan } from "@/lib/support"
import { requireAdmin } from "@/server/admin"
import { pushConfigured } from "@/server/push"
import { CAMPAIGN_RUBROS } from "@/server/queries/campaigns"
import { listAnnouncements } from "@/server/queries/control"

export const metadata: Metadata = { title: "Avisos en la app" }

export default async function AnnouncementsPage() {
  await requireAdmin()
  const announcements = await listAnnouncements()
  const announcementRows: AnnouncementRow[] = announcements.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    segment: [ANNOUNCEMENT_PLANS[a.plan as AnnouncementPlan] ?? a.plan, a.activity === "ALL" ? null : (ANNOUNCEMENT_ACTIVITY[a.activity as AnnouncementActivity] ?? a.activity), a.rubros.join(", ") || null].filter(Boolean).join(", "),
    recipients: a.recipients,
    read: a.read,
    push: a.push,
    at: formatDateTime(a.createdAt, ADMIN_TZ),
  }))

  return (
    <AdminView id="avisos">
      <AnnouncementsAdmin rubros={[...CAMPAIGN_RUBROS]} rows={announcementRows} canPush={pushConfigured()} />
    </AdminView>
  )
}
