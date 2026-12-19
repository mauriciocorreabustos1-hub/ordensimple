import { formatNumber, formatPercent } from "@/lib/currency"

// Comparaciones y metas del panel. Solo cálculo: se prueba en tests/panel.test.ts.

export type Trend = { label: string; tone: "up" | "down" | "same" }

/** Cuánto cambió frente al período anterior. Con cifras chicas se dice en unidades: "de 2 a 3" no es un "+50%" que sirva. */
export function trend(current: number, previous: number, money = false): Trend {
  const diff = current - previous
  if (diff === 0) return { label: "igual", tone: "same" }
  const tone = diff > 0 ? "up" : "down"
  const sign = diff > 0 ? "+" : "−"
  if (previous === 0 && money) return { label: "antes $0", tone }
  if (previous < 10 && !money) return { label: `${sign}${formatNumber(Math.abs(diff))}`, tone }
  if (current >= previous * 10) return { label: `×${formatNumber(Math.round(current / previous))}`, tone }
  const pct = Math.round((Math.abs(diff) / previous) * 100)
  return pct ? { label: `${sign}${formatNumber(pct)}%`, tone } : { label: "igual", tone: "same" }
}

/** Parte de un total, o null si no hay de qué calcularla. */
export const rate = (n: number, of: number) => (of ? n / of : null)

/** Con menos personas que esto, un porcentaje salta demasiado para compararlo. */
const MIN_PEOPLE = 10

/** Cambio entre dos porcentajes, en puntos: de 20% a 25% son 5 puntos. Con grupos chicos dice cuántos eran, sin juzgar. */
export function pointsTrend(n: number, of: number, before: number, beforeOf: number): Trend | null {
  if (!of || !beforeOf) return null
  if (of < MIN_PEOPLE || beforeOf < MIN_PEOPLE) return { label: `antes ${formatNumber(before)} de ${formatNumber(beforeOf)}`, tone: "same" }
  const points = Math.round((n / of - before / beforeOf) * 100)
  if (!points) return { label: "igual", tone: "same" }
  return { label: `${points > 0 ? "+" : "−"}${Math.abs(points)} ${Math.abs(points) === 1 ? "punto" : "puntos"}`, tone: points > 0 ? "up" : "down" }
}

export type GoalStatus = "lograda" | "en-ritmo" | "atrasada" | "sin-datos"
export type GoalProgress = { status: GoalStatus; /** 0 a 1. */ share: number; note: string }

/** Meta de cantidad: se compara con lo que ya debería llevar según los días que pasaron del mes. */
export function countGoal(current: number, goal: number, elapsed: number, days: number): GoalProgress {
  const share = Math.min(1, current / goal)
  if (current >= goal) return { status: "lograda", share, note: "Meta cumplida." }
  const projected = elapsed > 0 ? Math.round((current / elapsed) * days) : 0
  // Los primeros dos días no dicen nada del mes.
  if (elapsed < 2) return { status: "sin-datos", share, note: `Faltan ${formatNumber(goal - current)}.` }
  return projected >= goal
    ? { status: "en-ritmo", share, note: `A este ritmo el mes cierra en ${formatNumber(projected)}.` }
    : { status: "atrasada", share, note: `A este ritmo el mes cierra en ${formatNumber(projected)}. Faltan ${formatNumber(goal - current)}.` }
}

/** Meta de porcentaje sobre las cuentas nuevas del mes. */
export function rateGoal(done: number, of: number, goal: number): GoalProgress {
  if (!of) return { status: "sin-datos", share: 0, note: "Aún no hay cuentas nuevas este mes." }
  const current = (done / of) * 100
  const share = Math.min(1, current / goal)
  const base = `${formatNumber(done)} de ${formatNumber(of)}`
  if (current >= goal) return { status: "lograda", share, note: `${base}. Sobre la meta.` }
  const missing = Math.ceil((goal / 100) * of) - done
  return { status: "atrasada", share, note: `${base}. ${missing === 1 ? "Falta 1 persona" : `Faltan ${formatNumber(missing)} personas`} para llegar a ${formatPercent(goal / 100, 1)}.` }
}
