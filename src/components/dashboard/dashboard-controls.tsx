"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Eye, EyeOff, SlidersHorizontal } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { DASHBOARD_WIDGETS, type DashboardWidget } from "@/lib/dashboard-widgets"
import { setHiddenWidgets } from "@/server/actions/dashboard"

const PRIVACY_KEY = "os-privado"
const PRIVACY_EVENT = "ordensimple:privado"
const subscribe = (fn: () => void) => {
  // Si se cambia en otra pestaña, esta también obedece.
  const other = (e: StorageEvent) => {
    if (e.key !== PRIVACY_KEY) return
    document.documentElement.toggleAttribute("data-privado", e.newValue === "1")
    fn()
  }
  window.addEventListener(PRIVACY_EVENT, fn)
  window.addEventListener("storage", other)
  return () => {
    window.removeEventListener(PRIVACY_EVENT, fn)
    window.removeEventListener("storage", other)
  }
}
const isPrivate = () => document.documentElement.hasAttribute("data-privado")

/** Modo privado: difumina los montos del inicio y de OrdenRadar en este aparato (para cuando hay alguien mirando). */
export function PrivacyToggle() {
  // El atributo lo pone el script inicial antes de pintar (src/app/layout.tsx), para que los montos nunca se vean ni un instante.
  const on = React.useSyncExternalStore(subscribe, isPrivate, () => false)
  function toggle() {
    const next = !on
    document.documentElement.toggleAttribute("data-privado", next)
    window.dispatchEvent(new Event(PRIVACY_EVENT))
    try {
      if (next) localStorage.setItem(PRIVACY_KEY, "1")
      else localStorage.removeItem(PRIVACY_KEY)
    } catch {}
  }
  const Icon = on ? EyeOff : Eye
  return (
    <Button variant="outline" size="sm" onClick={toggle} aria-pressed={on}>
      <Icon className="size-4" aria-hidden />
      {on ? "Mostrar montos" : "Ocultar montos"}
    </Button>
  )
}

/** Elegir qué secciones se ven en el inicio. Lo que se esconde es solo para esta persona. */
// `hidden` trae también las que hoy no se ofrecen (por el plan o el Modo Fácil): al guardar se conservan.
export function CustomizeDashboard({ hidden, available }: { hidden: DashboardWidget[]; available: DashboardWidget[] }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [off, setOff] = React.useState<Set<DashboardWidget>>(new Set(hidden))
  const [busy, setBusy] = React.useState(false)
  const [refreshing, startRefresh] = React.useTransition()
  const widgets = DASHBOARD_WIDGETS.filter((w) => available.includes(w.id))

  async function save() {
    setBusy(true)
    const r = await setHiddenWidgets([...off])
    setBusy(false)
    if (!r.ok) return toast.error(r.message)
    toast.success(r.message)
    setOpen(false)
    startRefresh(() => router.refresh())
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={refreshing}
        onClick={() => {
          setOff(new Set(hidden))
          setOpen(true)
        }}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Personalizar
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Personalizar tu inicio" description="Elige qué secciones ver. Solo cambia tu inicio, no el de tu equipo." noAutoFocus>
        <ul className="divide-y rounded-xl border">
          {widgets.map((w) => (
            <li key={w.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{w.label}</span>
                  <span className="block text-xs text-muted-foreground">{w.hint}</span>
                </span>
                <Switch
                  checked={!off.has(w.id)}
                  onCheckedChange={(show) =>
                    setOff((prev) => {
                      const next = new Set(prev)
                      if (show) next.delete(w.id)
                      else next.add(w.id)
                      return next
                    })
                  }
                />
              </label>
            </li>
          ))}
        </ul>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setOff((prev) => new Set([...prev].filter((id) => !available.includes(id))))} disabled={!widgets.some((w) => off.has(w.id))}>
            Mostrar todo
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </AppModal>
    </>
  )
}
