import type { Metadata } from "next"
import { AdminView, Block } from "@/components/admin/admin-view"
import { AdminsManager } from "@/components/admin/admins-manager"
import { OwnerReportPanel } from "@/components/admin/owner-report-panel"
import { ADMIN_TZ } from "@/lib/admin-range"
import { addDays, dateKeyToUtc, formatDate } from "@/lib/dates"
import { db } from "@/lib/db"
import { isAdminEmail, listAdmins, requireAdmin } from "@/server/admin"

export const metadata: Metadata = { title: "Administradores" }

export default async function TeamPage() {
  const me = await requireAdmin()
  const [admins, report] = await Promise.all([listAdmins(), db.ownerReportSettings.findUnique({ where: { id: "default" } })])
  const canManage = isAdminEmail(me.email)
  return (
    <AdminView id="equipo">
      <AdminsManager
        admins={admins.map((a) => ({
          email: a.email,
          owner: a.owner,
          name: a.user?.name ?? null,
          verified: a.user ? a.user.emailVerified : null,
          twoFactor: a.user ? a.user.twoFactorEnabled : null,
        }))}
        canManage={canManage}
      />
      <Block id="informe" title="Informe semanal" description="Cómo fue la semana frente a la anterior, cómo van las metas y qué conviene hacer. Llega por correo a los dueños del panel.">
        <OwnerReportPanel
          enabled={report?.enabled ?? true}
          last={report?.lastWeek ? formatDate(addDays(dateKeyToUtc(report.lastWeek, ADMIN_TZ), -7, ADMIN_TZ), ADMIN_TZ, { day: "numeric", month: "long" }) : null}
          canManage={canManage}
        />
      </Block>
    </AdminView>
  )
}
