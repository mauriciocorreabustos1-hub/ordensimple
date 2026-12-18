import type { Metadata } from "next"
import { AdminView } from "@/components/admin/admin-view"
import { AdminsManager } from "@/components/admin/admins-manager"
import { isAdminEmail, listAdmins, requireAdmin } from "@/server/admin"

export const metadata: Metadata = { title: "Administradores" }

export default async function TeamPage() {
  const me = await requireAdmin()
  const admins = await listAdmins()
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
        canManage={isAdminEmail(me.email)}
      />
    </AdminView>
  )
}
