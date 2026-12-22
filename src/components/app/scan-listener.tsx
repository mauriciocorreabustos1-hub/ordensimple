"use client"

import * as React from "react"
import { toast } from "sonner"
import { scanTracker as tracker } from "@/lib/scan"
import { checkDigitProblem, findByCode } from "@/lib/barcodes"
import { findScaleItem, parseScaleCode, type ScaleConfig } from "@/lib/scale"
import { scanBeep } from "@/components/app/barcode-scanner"

function isEditable(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit", "reset", "file", "range", "color", "image"].includes(el.type)
}

/** Lectura que cayó en un campo de precio o cantidad: se devuelve el campo como estaba y la lectura va a la pantalla. */
const SCAN_EVENT = "ordensimple:lectura"
const isNumberField = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && (el.type === "number" || el.inputMode === "numeric" || el.inputMode === "decimal")

function setFieldValue(el: HTMLInputElement, value: string) {
  // Por el "setter" nativo, para que React se entere del cambio.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value)
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

/**
 * Va una vez en el panel. Cuando un lector escribe en un campo:
 * - su Enter no envía el formulario por accidente (salvo en los buscadores, donde buscar es lo que se quiere);
 * - si el lector termina con Tab, el código se toma igual que con Enter y el cursor no salta al campo siguiente;
 * - si cae en un campo de precio o cantidad, ese campo vuelve a lo que tenía (no queda un precio de 13 dígitos).
 * `enabled`: el negocio puede apagar la detección del lector (Configuración, sección Lector y balanza).
 */
export function ScanGuard({ enabled = true }: { enabled?: boolean }) {
  React.useEffect(() => {
    if (!enabled) return
    const track = tracker()
    let before: { el: HTMLInputElement; value: string; at: number } | null = null
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el instanceof HTMLTextAreaElement) return void track(e)
      if (isNumberField(el) && e.key.length === 1 && (!before || before.el !== el || e.timeStamp - before.at > 150)) before = { el, value: el.value, at: e.timeStamp }
      if (before && e.key.length === 1) before.at = e.timeStamp
      const code = track(e)
      if (!code) return
      // Un código de barras (8 o más caracteres) no es un precio ni una cantidad; lo corto puede ser alguien tecleando rápido.
      if (isNumberField(el) && before?.el === el && code.length >= 8) {
        e.preventDefault()
        setFieldValue(el, before.value)
        before = null
        window.dispatchEvent(new CustomEvent(SCAN_EVENT, { detail: code }))
        return
      }
      if (!isEditable(el)) {
        // Con el foco en un botón o enlace, el Enter (o Tab) del lector no lo presiona: la lectura la toma la pantalla.
        e.preventDefault()
        return
      }
      const form = el.closest("form")
      // Solo los buscadores declarados (un formulario sin "method" también dice "get", así que eso no sirve para saberlo).
      const search = form && (form.getAttribute("role") === "search" || form.getAttribute("method")?.toLowerCase() === "get")
      if (e.key === "Tab") {
        e.preventDefault()
        // Lo mismo que un Enter para el campo (agregar el código, buscar el producto…).
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }))
        if (search) form.requestSubmit()
      } else if (form && !search) {
        // El campo recibe su Enter (para agregar el producto); lo que no pasa es que se guarde todo el formulario.
        e.preventDefault()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [enabled])
  return null
}

const ScaleContext = React.createContext<{ config: ScaleConfig | null; decimals: number; scanner: boolean }>({ config: null, decimals: 0, scanner: true })

/**
 * Formato de las etiquetas de balanza del negocio y si se usa lector (Configuración, sección Lector y balanza).
 * Va una vez, en el layout.
 */
export function ScaleProvider({ config, decimals, scanner, children }: { config: ScaleConfig | null; decimals: number; scanner: boolean; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ config, decimals, scanner }), [config, decimals, scanner])
  return <ScaleContext.Provider value={value}>{children}</ScaleContext.Provider>
}

/**
 * Busca lo leído: primero el código exacto; si no está y es una etiqueta de balanza, el producto con su peso.
 * `quantity` es null cuando es un código normal (se suma 1).
 */
export function useFindScanned() {
  const { config, decimals } = React.useContext(ScaleContext)
  return React.useCallback(
    <T extends { codes?: string[]; price: number; saleUnit?: string | null }>(products: T[], code: string): { product: T; quantity: number | null } | null => {
      const exact = findByCode(products, code)
      if (exact) return { product: exact, quantity: null }
      return findScaleItem(products, code, config, decimals)
    },
    [config, decimals],
  )
}

/** Código del producto dentro de una etiqueta de balanza (sin el peso), o null si lo leído no es una. */
export function useScalePlu() {
  const { config } = React.useContext(ScaleContext)
  return React.useCallback((code: string) => {
    const read = parseScaleCode(code, config)
    return read ? String(Number(read.plu)) : null
  }, [config])
}

/** Aviso de cada lectura: reemplaza al de la lectura anterior en vez de apilarse. */
let lastScanToast: string | number | undefined
export function scanToast(ok: boolean, message: string, action?: { label: string; onClick: () => void }) {
  if (lastScanToast !== undefined) toast.dismiss(lastScanToast)
  lastScanToast = (ok ? toast.success : toast.error)(message, { action, duration: ok ? 1500 : action ? 8000 : 4000 })
}

/** Código que no está en ningún producto: se ofrece crearlo con el código ya puesto. */
/**
 * Lectura cortada o mal leída (un EAN o UPC cuyo último dígito no calza): se pide escanear de nuevo,
 * en vez de decir que el producto no existe u ofrecer crearlo con un código malo. Devuelve si lo era.
 */
export function badReadToast(code: string) {
  if (!checkDigitProblem(code)) return false
  scanToast(false, `El código ${code} salió incompleto o mal leído. Escanéalo de nuevo.`)
  return true
}

export function unknownCodeToast(code: string, go: (href: string) => void, plu?: string | null) {
  if (!plu && badReadToast(code)) return
  // De una etiqueta de balanza se crea el producto con su código de balanza, no con el peso del momento.
  const create = plu ?? code
  scanToast(false, plu ? `No hay un producto con el código de balanza ${plu}.` : `No hay un producto con el código ${code}.`, {
    label: "Crear producto",
    onClick: () => go(`/dashboard/productos?nuevo=${encodeURIComponent(create)}`),
  })
}

/**
 * Lecturas hechas sin ningún campo seleccionado (el lector "escribe en el aire"): se reciben aquí en vez de perderse.
 * `scope`: si hay una ventana abierta, solo escucha si la de más arriba contiene este elemento (así la página de atrás no actúa).
 * Si `onScan` devuelve si encontró el código, suena el bip de correcto o de error.
 */
export function useBarcodeScan(onScan: (code: string) => boolean | void, { enabled = true, scope }: { enabled?: boolean; scope?: React.RefObject<HTMLElement | null> } = {}) {
  const handler = React.useEffectEvent(onScan)
  const { scanner } = React.useContext(ScaleContext)
  const on = enabled && scanner
  React.useEffect(() => {
    if (!on) return
    const track = tracker()
    let previous = { code: "", at: 0 }
    /** Si esta pantalla debe tomar la lectura (y no la de atrás de una ventana abierta). */
    const mine = () => {
      const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')]
      const el = scope?.current
      if (dialogs.length) return Boolean(el && dialogs[dialogs.length - 1].contains(el))
      return !(el && el.closest('[role="dialog"]'))
    }
    const take = (code: string) => {
      // Algunos lectores mandan el código dos veces en el mismo instante (o Enter y salto de línea): se toma una vez.
      // Volver a escanear el mismo producto (otra unidad) toma más que eso y sí cuenta.
      const now = Date.now()
      if (previous.code === code && now - previous.at < 250) return
      previous = { code, at: now }
      const ok = handler(code)
      if (typeof ok === "boolean") scanBeep(ok)
    }
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(document.activeElement)) return
      const code = track(e)
      if (!code || !mine()) return
      e.preventDefault()
      take(code)
    }
    // Lecturas que cayeron en un campo de precio o cantidad (ScanGuard las devuelve aquí).
    const onRouted = (e: Event) => {
      const code = (e as CustomEvent<string>).detail
      if (typeof code === "string" && mine()) take(code)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener(SCAN_EVENT, onRouted)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener(SCAN_EVENT, onRouted)
    }
  }, [on, scope])
}
