"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarDays, ClipboardList, Home, LogOut, Menu, Plus, Receipt, ShoppingBag } from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import type { Role } from "@/generated/prisma/enums"
import { NavLinks } from "@/components/app/app-sidebar"
import { useQuickActions } from "@/components/app/quick-actions"
import { SocialButtons, WhatsAppButton } from "@/components/landing/social-links"
import { useSignOut } from "@/components/app/user-menu"
import { isActive, navItemsFor, type NavProfile } from "@/lib/navigation"
import { mobileShortcut } from "@/lib/menu-prefs"
import { useMenuPrefs } from "@/components/app/menu-prefs"
import { cn } from "@/lib/utils"

/** Barra inferior para celular: lo más usado a un toque, el resto en "Más". */
export function MobileNav({
  userName,
  userEmail,
  role,
  profile = {},
  showPro = true,
}: {
  userName: string
  userEmail: string
  role: Role
  profile?: NavProfile
  showPro?: boolean
}) {
  const pathname = usePathname()
  const { open } = useQuickActions()
  const signOut = useSignOut()
  const { favorites } = useMenuPrefs()
  const own = mobileShortcut(navItemsFor(role, profile), favorites)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [plusOpen, setPlusOpen] = React.useState(false)

  const tab = (href: string, label: string, Icon: typeof Home) => {
    const active = isActive(pathname, href)
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
          active && "text-primary",
        )}
      >
        <Icon className="size-5" />
        <span className="max-w-full truncate px-0.5">{label}</span>
      </Link>
    )
  }

  return (
    <>
      <nav
        aria-label="Navegación"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80 lg:hidden"
      >
        <div className="mx-auto flex h-16 max-w-lg items-stretch px-2">
          {tab("/dashboard", "Inicio", Home)}
          {tab("/dashboard/ventas", "Ventas", ShoppingBag)}
          <div className="flex flex-1 items-center justify-center">
            <button
              type="button"
              onClick={() => setPlusOpen(true)}
              className="-mt-6 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background transition-transform active:scale-95"
              aria-label="Registrar venta o gasto"
            >
              <Plus className="size-6" />
            </button>
          </div>
          {/* La primera favorita. Sin favoritas: en restaurantes y cafés las comandas van a un toque, y Gastos sigue en "Más". */}
          {own
            ? tab(own.href, own.label, own.icon)
            : profile.food
            ? tab("/dashboard/comandas", "Comandas", ClipboardList)
            : profile.services
              ? tab("/dashboard/agenda", "Agenda", CalendarDays)
              : tab("/dashboard/gastos", "Gastos", Receipt)}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground"
          >
            <Menu className="size-5" />
            Más
          </button>
        </div>
      </nav>

      <Sheet open={plusOpen} onOpenChange={setPlusOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="text-center">
            <SheetTitle>¿Qué quieres registrar?</SheetTitle>
          </SheetHeader>
          <div className="grid grid-cols-2 gap-3 px-4">
            <button
              type="button"
              onClick={() => {
                setPlusOpen(false)
                open("sale")
              }}
              className="flex flex-col items-center gap-2 rounded-2xl bg-primary px-4 py-6 text-primary-foreground"
            >
              <ShoppingBag className="size-7" />
              <span className="font-semibold">Venta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlusOpen(false)
                open("expense")
              }}
              className="flex flex-col items-center gap-2 rounded-2xl border-2 border-chart-2/40 bg-chart-2/10 px-4 py-6 text-foreground [&_svg]:text-chart-2"
            >
              <Receipt className="size-7" />
              <span className="font-semibold">Gasto</span>
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-[85%] max-w-xs gap-0 p-0">
          <SheetHeader className="border-b">
            <SheetTitle className="truncate text-left">{userName}</SheetTitle>
            <p className="truncate text-left text-xs text-muted-foreground">{userEmail}</p>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-3">
            <NavLinks role={role} profile={profile} showPro={showPro} onNavigate={() => setMenuOpen(false)} />
            <div className="mt-3 border-t px-1 pt-3">
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Síguenos: trucos para tu negocio</p>
              <SocialButtons tone="sidebar" />
              <WhatsAppButton tone="sidebar" text="Hola, necesito ayuda con OrdenSimple" />
            </div>
          </div>
          <div className="border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-destructive hover:bg-destructive/10"
            >
              <LogOut className="size-4" />
              Cerrar sesión
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
