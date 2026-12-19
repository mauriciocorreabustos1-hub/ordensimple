"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  BellRing, ClipboardList, Crown, Filter, Handshake, HeartPulse, KeyRound, LayoutDashboard, LifeBuoy, Mail, Megaphone, PanelLeft, ServerCog, ShieldCheck, TrendingUp, Users, Wallet, type LucideIcon,
} from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ADMIN_GROUPS, ADMIN_SECTIONS, LEGACY_HASHES, type AdminSectionId } from "@/lib/admin-sections"
import { cn } from "@/lib/utils"

const ICONS: Record<AdminSectionId, LucideIcon> = {
  resumen: LayoutDashboard, usuarios: Users, clientes: HeartPulse, soporte: LifeBuoy, activacion: Filter, crecimiento: TrendingUp, ingresos: Wallet, planes: Crown,
  vendedores: Handshake, licencias: KeyRound, reactivacion: BellRing, correos: Mail, avisos: Megaphone, sistema: ServerCog, equipo: ShieldCheck, registro: ClipboardList,
}

export type NavBadges = Partial<Record<AdminSectionId, { count: number; tone: "danger" | "warning" }>>

const isOn = (pathname: string, href: string) => (href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))

/**
 * El panel como un archivador: cada vista es una pestaña que se une a la hoja que abre. En el celular las pestañas van en un
 * menú que se abre desde la barra de la vista actual.
 */
export function AdminNav({ badges = {} }: { badges?: NavBadges }) {
  const pathname = usePathname()
  const [open, setOpen] = React.useState(false)
  const current = (Object.keys(ADMIN_SECTIONS) as AdminSectionId[]).find((id) => isOn(pathname, ADMIN_SECTIONS[id].href)) ?? "resumen"
  const Icon = ICONS[current]
  const pending = Object.entries(badges).some(([id, b]) => id !== current && b?.tone === "danger" && b.count > 0)

  return (
    <>
      <nav aria-label="Vistas del panel" className="relative z-10 -mr-px hidden self-start overflow-y-auto overscroll-contain pt-4 pb-6 [scrollbar-width:none] lg:sticky lg:top-[calc(env(safe-area-inset-top)+3.5rem)] lg:block lg:max-h-[calc(100dvh-3.5rem)]">
        <Groups pathname={pathname} badges={badges} />
      </nav>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="mb-3 flex min-h-12 w-full items-center gap-3 rounded-xl border bg-background px-4 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <Icon className="size-4 text-primary" aria-hidden />
        <span className="flex-1">{ADMIN_SECTIONS[current].label}</span>
        {pending ? <span className="size-2 rounded-full bg-danger" aria-label="Hay pendientes en otras vistas" /> : null}
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <PanelLeft className="size-4" aria-hidden />
          Cambiar vista
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[18rem] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Vistas del panel</SheetTitle>
          </SheetHeader>
          <nav aria-label="Vistas del panel" className="px-3 pb-8">
            <Groups pathname={pathname} badges={badges} inSheet onNavigate={() => setOpen(false)} />
          </nav>
        </SheetContent>
      </Sheet>
    </>
  )
}

function Groups({ pathname, badges, inSheet, onNavigate }: { pathname: string; badges: NavBadges; inSheet?: boolean; onNavigate?: () => void }) {
  // Las fechas elegidas acompañan de una vista a otra: las mismas en todas las cifras.
  const params = useSearchParams()
  const [desde, hasta] = [params.get("desde"), params.get("hasta")]
  const dates = desde && hasta ? `?${new URLSearchParams({ desde, hasta })}` : ""
  return (
    <div className="space-y-4">
      {ADMIN_GROUPS.map((g) => (
        <div key={g.label}>
          <p className="mb-1 px-3.5 text-xs text-muted-foreground">{g.label}</p>
          <ul>
            {g.items.map((id) => {
              const s = ADMIN_SECTIONS[id]
              const Icon = ICONS[id]
              const on = isOn(pathname, s.href)
              const badge = badges[id]
              return (
                <li key={id}>
                  <Link
                    href={`${s.href}${dates}`}
                    prefetch={false}
                    onClick={onNavigate}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-10 items-center gap-2.5 border px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                      inSheet ? "min-h-11 rounded-xl" : "rounded-l-xl border-r-0",
                      on ? "border-border bg-background font-medium text-foreground" : "border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground",
                      on && inSheet && "bg-accent/60",
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", on ? "text-primary" : "opacity-70")} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    {badge?.count ? (
                      <span className={cn("tabular rounded-full px-1.5 text-xs leading-5", badge.tone === "danger" ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning")}>
                        {badge.count.toLocaleString("es-CL")}
                      </span>
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** Enlaces de antes (/admin#errores): lleva a la vista donde está ahora esa parte, con los mismos filtros. */
export function LegacyHash() {
  const router = useRouter()
  React.useEffect(() => {
    const go = () => {
      const target = LEGACY_HASHES[decodeURIComponent(location.hash.slice(1))]
      if (!target) return
      const [path, hash] = target.split("#")
      router.replace(`${path}${location.search}${hash ? `#${hash}` : ""}`)
    }
    go()
    window.addEventListener("hashchange", go)
    return () => window.removeEventListener("hashchange", go)
  }, [router])
  return null
}
