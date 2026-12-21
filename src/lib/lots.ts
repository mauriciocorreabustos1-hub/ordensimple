// Lotes con vencimiento. Cada lote sabe cuánto le queda; el descuento lo hace la base de datos cuando baja el stock
// (ver la migración lotes_y_subrecetas): primero sale lo que no tiene fecha y después lo que vence antes.

export type LotLike = { remaining: number; expiresAt: Date }

/** Cuánto del stock vence antes de esa fecha: lo de esos lotes o, si no usa lotes, todo el stock con fecha. */
export function expiringQuantity(p: { stock: number; expiresAt: Date | null; lots: LotLike[] }, until: Date) {
  if (p.lots.length) return round(p.lots.reduce((s, l) => s + (l.expiresAt < until ? l.remaining : 0), 0))
  return p.expiresAt && p.expiresAt < until ? Math.max(0, p.stock) : 0
}

/** Cuánto del stock no tiene fecha anotada. */
export function undatedQuantity(stock: number, lots: { remaining: number }[]) {
  return Math.max(0, round(stock - lots.reduce((s, l) => s + l.remaining, 0)))
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** Filtro de Prisma: los lotes a los que todavía les queda algo, primero el que vence antes. */
export const OPEN_LOTS = { where: { remaining: { gt: 0 } }, orderBy: [{ expiresAt: "asc" as const }, { createdAt: "asc" as const }], select: { remaining: true, expiresAt: true } }
