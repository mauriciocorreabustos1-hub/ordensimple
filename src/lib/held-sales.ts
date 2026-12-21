// Ventas en espera: una venta a medio hacer que se guarda en este equipo mientras se atiende a otra persona.
// No es una venta todavía: no suma, no descuenta stock y no se ve en otros equipos.

export type HeldLine = { productId: string; description: string; quantity: number; unitPrice: number; manual?: boolean }
export type HeldSale = { id: string; businessId: string; savedAt: string; customerName: string; total: number; lines: HeldLine[] }

const KEY = "ventas-en-espera:v1"
/** Lo más que se guarda por negocio. */
export const MAX_HELD = 20

function readAll(): HeldSale[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(list) ? list.filter((h) => h && typeof h.id === "string" && Array.isArray(h.lines)) : []
  } catch {
    return []
  }
}

export const heldSales = (businessId: string) => readAll().filter((h) => h.businessId === businessId)

/** Guarda una venta en espera. False si este equipo no deja guardar o ya hay demasiadas. */
export function holdSale(sale: HeldSale) {
  if (heldSales(sale.businessId).length >= MAX_HELD) return false
  try {
    localStorage.setItem(KEY, JSON.stringify([...readAll(), sale]))
    return true
  } catch {
    return false
  }
}

export function dropHeld(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(readAll().filter((h) => h.id !== id)))
  } catch {}
}
