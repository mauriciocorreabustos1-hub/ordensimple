"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Bell, CalendarClock, CalendarDays, FileText, Globe, Loader2, Package, Receipt, Search, ShoppingBag, Truck, Users, type LucideIcon } from "lucide-react"
import { useQuickActions } from "@/components/app/quick-actions"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import type { Role } from "@/generated/prisma/enums"
import { navItemsFor, type NavProfile } from "@/lib/navigation"
import { favoriteItems } from "@/lib/menu-prefs"
import { useMenuPrefs } from "@/components/app/menu-prefs"
import { can } from "@/lib/roles"
import { SETTINGS_SECTIONS, settingsHref } from "@/lib/settings-sections"
import { cn } from "@/lib/utils"
import { searchBusiness, type SearchHit } from "@/server/actions/search"

const OPEN = "abrir-buscador"
const ICONS: Record<SearchHit["group"], LucideIcon> = { Productos: Package, Clientes: Users, Proveedores: Truck, Ventas: ShoppingBag, "Pedidos web": Globe, Citas: CalendarDays, Cotizaciones: FileText, "Por pagar": CalendarClock, Gastos: Receipt }

/** Otras palabras con que la gente busca cada sección. */
const ALSO: Record<string, string> = {
  "/dashboard/caja": "cuadrar arqueo turno",
  "/dashboard/clientes": "fiado deudas cobrar mayorista",
  "/dashboard/gastos": "gastos fijos presupuesto arriendo cuentas",
  "/dashboard/productos": "precios codigos catalogo",
  "/dashboard/inventario": "stock merma vencimiento transformar",
  "/dashboard/tienda": "pagina web ecommerce despacho zonas portada colores qr catalogo",
  "/dashboard/proveedores": "pagos facturas pedidos compras",
  "/dashboard/resultados": "utilidad f29 impuestos ganancia",
  "/dashboard/fiscal": "sii facturas xml registro compras ventas rcv iva contador dte",
  "/dashboard/flujo-caja": "banco deposito conciliar",
  "/dashboard/ventas": "devolucion cambio boleta",
  "/dashboard/herramientas": "calculadora precio meta simulador",
  "/dashboard/radar": "alertas pronostico",
  "/dashboard/balance": "retiro prestamo sueldo",
}

type Item = { key: string; group: string; title: string; detail?: string; icon: LucideIcon; run: () => void }
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

/** El botón que abre el buscador: en la barra lateral o como ícono en el celular. */
export function SearchButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const open = () => window.dispatchEvent(new Event(OPEN))
  if (compact) {
    return (
      <button type="button" onClick={open} aria-label="Buscar en tu negocio" className={cn("flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent", className)}>
        <Search className="size-5" />
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={open}
      aria-keyshortcuts="Control+K"
      className={cn("flex h-9 w-full items-center gap-2.5 rounded-lg border bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground", className)}
    >
      <Search className="size-4" />
      <span className="flex-1 text-left">Buscar</span>
      <kbd className="font-sans text-xs">Ctrl K</kbd>
    </button>
  )
}

/** Busca productos, clientes, ventas, pedidos, citas, pagos, gastos y secciones desde cualquier pantalla. Va una sola vez, en el layout. */
export function GlobalSearch({ role, profile }: { role: Role; profile: NavProfile }) {
  const [open, setOpen] = React.useState(false)
  React.useEffect(() => {
    const show = () => setOpen(true)
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault()
        // Con otra ventana abierta (una venta a medias) no se abre encima.
        if (!document.querySelector('[role="dialog"][data-state="open"]')) setOpen(true)
      }
    }
    window.addEventListener(OPEN, show)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener(OPEN, show)
      window.removeEventListener("keydown", onKey)
    }
  }, [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="top-[max(1rem,env(safe-area-inset-top))] max-h-[80dvh] translate-y-0 grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:top-[12vh] sm:max-w-xl">
        <DialogTitle className="sr-only">Buscar en tu negocio</DialogTitle>
        <DialogDescription className="sr-only">Escribe un producto, un cliente, una venta, un pago, un monto o una sección.</DialogDescription>
        {open ? <SearchPanel role={role} profile={profile} onClose={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function SearchPanel({ role, profile, onClose }: { role: Role; profile: NavProfile; onClose: () => void }) {
  const router = useRouter()
  const { open: openAction } = useQuickActions()
  const { favorites } = useMenuPrefs()
  const [text, setText] = React.useState("")
  const [found, setFound] = React.useState<{ text: string; hits: SearchHit[]; failed?: boolean }>({ text: "", hits: [] })
  const [active, setActive] = React.useState(0)
  const listId = React.useId()
  const listRef = React.useRef<HTMLDivElement>(null)
  const query = text.trim()
  const searching = query.length >= 2 && found.text !== query

  // Espera a que deje de escribir; si llega tarde una respuesta vieja, se descarta.
  React.useEffect(() => {
    if (query.length < 2) return
    let stale = false
    const timer = setTimeout(async () => {
      const result = await searchBusiness(query).then(
        (hits) => ({ text: query, hits }),
        () => ({ text: query, hits: [], failed: true }),
      )
      if (!stale) setFound(result)
    }, 220)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query])

  const go = (href: string) => () => {
    onClose()
    router.push(href)
  }
  const words = plain(query).split(/\s+/).filter(Boolean)
  const fits = (s: string) => words.every((w) => plain(s).includes(w))
  const nav = navItemsFor(role, profile)
  const starred = favoriteItems(nav, favorites)
  const sections: (Item & { match: string })[] = [
    { key: "venta", group: "Registrar", title: "Registrar venta", match: "registrar venta vender nueva", icon: ShoppingBag, run: () => (onClose(), openAction("sale")) },
    { key: "gasto", group: "Registrar", title: "Registrar gasto", match: "registrar gasto nuevo compra", icon: Receipt, run: () => (onClose(), openAction("expense")) },
    ...[...starred, ...nav.filter((i) => !starred.includes(i))].map((i) => ({ key: i.href, group: "Ir a", title: i.label, match: `${i.label} ${ALSO[i.href] ?? ""}`, icon: i.icon, run: go(i.href) })),
    { key: "avisos", group: "Ir a", title: "Avisos", match: "avisos notificaciones alertas recordatorios", icon: Bell, run: go("/dashboard/avisos") },
    ...(can(role, "settings:manage") && words.length
      ? SETTINGS_SECTIONS.map((s) => ({ key: `conf-${s.id}`, group: "Ir a", title: `Configuración, ${s.label}`, match: `configuracion ${s.label} ${s.hint}`, icon: s.icon, run: go(settingsHref(s.id)) }))
      : []),
  ]
  const pages = sections.filter((s) => fits(s.match))
  const hits: Item[] = query.length >= 2 ? found.hits.map((h) => ({ key: `${h.group}-${h.id}`, group: h.group, title: h.title, detail: h.detail, icon: ICONS[h.group], run: go(h.href) })) : []
  // Sin escribir: lo de siempre. Escribiendo: primero los datos del negocio y después las secciones.
  const items: Item[] = words.length ? [...hits, ...pages.slice(0, 6)] : pages.slice(0, 8)
  const index = Math.min(active, Math.max(0, items.length - 1))

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!items.length) return
      const next = (index + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length
      setActive(next)
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" })
    } else if (e.key === "Enter") {
      e.preventDefault()
      // Mientras busca, Enter espera: el primero de la lista puede cambiar.
      if (!searching) items[index]?.run()
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        {searching ? <Loader2 className="size-5 shrink-0 animate-spin text-muted-foreground" /> : <Search className="size-5 shrink-0 text-muted-foreground" />}
        <input
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={items[index] ? `${listId}-${index}` : undefined}
          aria-label="Buscar en tu negocio"
          placeholder="Producto, cliente, venta o monto"
          maxLength={60}
          autoComplete="off"
          enterKeyHint="go"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button type="button" onClick={onClose} className="shrink-0 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent">
          Cerrar
        </button>
      </div>
      <div ref={listRef} id={listId} role="listbox" aria-label="Resultados" className="overflow-y-auto p-2">
        {items.map((item, i) => (
          <React.Fragment key={item.key}>
            {i === 0 || items[i - 1].group !== item.group ? (
              <p role="presentation" className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {item.group}
              </p>
            ) : null}
            <div
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === index}
              onClick={item.run}
              onMouseMove={() => i !== index && setActive(i)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm", i === index && "bg-accent text-accent-foreground")}
            >
              <item.icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              {item.detail ? <span className="tabular max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">{item.detail}</span> : null}
            </div>
          </React.Fragment>
        ))}
        <p role="status" className={cn("px-3 text-sm text-muted-foreground", !items.length && !searching && "py-6 text-center")}>
          {items.length || searching ? "" : `No encontramos nada con “${query}”.`}
        </p>
        {found.failed && found.text === query ? <p className="px-3 py-2 text-xs text-muted-foreground">No pudimos buscar en tus datos. Revisa tu conexión.</p> : null}
      </div>
    </>
  )
}
