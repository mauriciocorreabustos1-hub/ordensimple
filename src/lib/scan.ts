import { cleanCode } from "@/lib/barcodes"

/**
 * Lectores de código USB o Bluetooth: funcionan como un teclado que escribe el código muy rápido y termina con
 * Enter (o Tab, según cómo venga configurado). Una persona no escribe 4 o más teclas con menos de 50 ms entre cada una (en promedio),
 * así se distingue una lectura de lo que se teclea a mano.
 */
export const SCAN_MAX_GAP = 50
export const SCAN_MIN_LENGTH = 4

type Key = { key: string; timeStamp: number; target: unknown; isTrusted: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }
type Burst = { text: string; first: number; last: number; target: unknown }

/** Lleva la cuenta de lo que se escribe rápido; devuelve el código cuando llega Enter o Tab al final de una lectura. */
export function scanTracker() {
  let burst: Burst | null = null
  return (e: Key): string | null => {
    if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) {
      burst = null
      return null
    }
    const now = e.timeStamp
    const fresh = burst !== null && burst.target === e.target && now - burst.last <= SCAN_MAX_GAP * 2.5
    if (e.key === "Enter" || e.key === "Tab") {
      const b = fresh ? burst! : null
      burst = null
      if (!b || b.text.length < SCAN_MIN_LENGTH || (b.last - b.first) / (b.text.length - 1) > SCAN_MAX_GAP) return null
      return cleanCode(b.text) || null
    }
    if (e.key.length !== 1) return null
    burst = fresh ? { ...burst!, text: burst!.text + e.key, last: now } : { text: e.key, first: now, last: now, target: e.target }
    return null
  }
}
