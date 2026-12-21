// Antigüedad de lo que te deben y de lo que debes. Solo cuentas, sin base de datos.

export type AgingBucket = { label: string; total: number; count: number; tone: "ok" | "warn" | "danger" }

function group(rows: { amount: number; days: number }[], limits: { label: string; tone: AgingBucket["tone"]; test: (days: number) => boolean }[]): AgingBucket[] {
  return limits.map(({ label, tone, test }) => {
    const inside = rows.filter((r) => test(r.days))
    return { label, tone, count: inside.length, total: inside.reduce((s, r) => s + r.amount, 0) }
  })
}

/** Lo que te deben, según hace cuántos días debe cada cliente. */
export const receivableAging = (rows: { amount: number; days: number }[]) =>
  group(rows, [
    { label: "Hasta 30 días", tone: "ok", test: (d) => d <= 30 },
    { label: "31 a 60 días", tone: "warn", test: (d) => d > 30 && d <= 60 },
    { label: "Más de 60 días", tone: "danger", test: (d) => d > 60 },
  ])

/** Lo que debes: `days` son los días que faltan para el vencimiento (negativo = atrasado). */
export const payableAging = (rows: { amount: number; days: number }[]) =>
  group(rows, [
    { label: "Atrasado", tone: "danger", test: (d) => d < 0 },
    { label: "Vence en 7 días", tone: "warn", test: (d) => d >= 0 && d <= 7 },
    { label: "Más adelante", tone: "ok", test: (d) => d > 7 },
  ])
