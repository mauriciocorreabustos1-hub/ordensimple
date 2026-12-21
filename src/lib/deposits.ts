// Conciliación: lo cobrado con tarjeta, transferencia u otro medio contra lo que llegó al banco. Solo cuentas.

export const DEPOSIT_CHANNELS = [
  { value: "CARD", label: "Tarjetas", methods: ["DEBIT", "CREDIT"] },
  { value: "TRANSFER", label: "Transferencias", methods: ["TRANSFER"] },
  { value: "OTHER", label: "Otros medios", methods: ["OTHER"] },
] as const

export type DepositChannel = (typeof DEPOSIT_CHANNELS)[number]["value"]

/** Lo que debería llegar por cada medio (las tarjetas, sin la comisión anotada), lo que llegó y lo que falta. */
export function reconcileDeposits(collected: { method: string; total: number }[], cardFee: number, deposits: { channel: string; amount: number }[]) {
  return DEPOSIT_CHANNELS.map((c) => {
    const gross = collected.filter((m) => (c.methods as readonly string[]).includes(m.method)).reduce((s, m) => s + m.total, 0)
    const fee = c.value === "CARD" ? cardFee : 0
    const expected = Math.max(0, gross - fee)
    const received = deposits.filter((d) => d.channel === c.value).reduce((s, d) => s + d.amount, 0)
    return { channel: c.value, label: c.label, gross, fee, expected, received, missing: expected - received }
  }).filter((r) => r.gross > 0 || r.received > 0)
}
