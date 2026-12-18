import { Suspense } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ShieldCheck } from "lucide-react"
import { AdminNav, type NavBadges } from "@/components/admin/admin-nav"
import { Logo } from "@/components/app/logo"
import { SignOutButton } from "@/components/app/user-menu"
import { requireAdmin } from "@/server/admin"
import { getNavCounts } from "@/server/queries/admin"

export const metadata: Metadata = {
  title: { default: "Administración · OrdenSimple", template: "%s · Administración" },
  robots: { index: false, follow: false },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return (
    <div className="min-h-dvh bg-muted/60">
      <header className="sticky top-safe z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[90rem] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo href="/" />
            <span className="hidden items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary sm:inline-flex">
              <ShieldCheck className="size-3.5" />
              Administración
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/dashboard" className="inline-flex h-9 items-center gap-1.5 px-2.5 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">Volver a mi negocio</span>
              <span className="max-[379px]:sr-only sm:hidden">Volver</span>
            </Link>
            <SignOutButton compact />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[90rem] px-4 py-4 sm:px-6 lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:pb-8">
        {/* Los contadores llegan después: la vista no los espera. */}
        <Suspense fallback={<AdminNav />}>
          <NavWithCounts />
        </Suspense>
        <main className="min-w-0 rounded-2xl border bg-background px-4 py-6 sm:px-6 lg:min-h-[calc(100dvh-7rem)] lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  )
}

async function NavWithCounts() {
  const c = await getNavCounts()
  const badges: NavBadges = {
    soporte: { count: c.tickets, tone: "danger" },
    planes: { count: c.expired, tone: "warning" },
    vendedores: { count: c.sellers, tone: "warning" },
    licencias: { count: c.licenses, tone: "danger" },
    correos: { count: c.unverified, tone: "warning" },
    sistema: { count: c.errors, tone: "danger" },
  }
  return <AdminNav badges={badges} />
}
