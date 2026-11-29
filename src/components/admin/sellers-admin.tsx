"use client"

import * as React from "react"
import { Check, ChevronDown, Copy, Loader2, Plus, UserRoundPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/app/field"
import { formatMoney } from "@/lib/currency"
import { COMMISSION_STATE_LABEL, type CommissionState } from "@/lib/sellers"
import { cn } from "@/lib/utils"
import { createSeller, markSellerPaid, saveSellerProgram, setSellerActive, voidCommission } from "@/server/actions/sellers"

type Program = { commissionPercent: number; commissionPayments: number; firstMonthDiscount: number; holdDays: number }
type Client = { id: string; name: string; since: Date | null; status: "paga" | "usa" | "registrado"; planName: string | null }
type Commission = { id: string; business: string; paidAmount: number; percent: number; amount: number; chargedAt: Date; availableAt: Date; state: CommissionState; note: string | null }
export type SellerRow = {
  id: string
  name: string
  email: string
  phone: string | null
  code: string
  active: boolean
  clients: Client[]
  paying: number
  totals: { pending: number; available: number; paid: number }
  commissions: Commission[]
}

const date = (d: Date | null) => (d ? new Date(d).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" }) : "")
const CLIENT_LABEL = { paga: "Paga el plan", usa: "Usa la app", registrado: "Registrado" } as const
const STATE_CLS: Record<CommissionState, string> = {
  PENDING: "bg-muted text-muted-foreground",
  AVAILABLE: "bg-warning/15 text-foreground",
  PAID: "bg-success/12 text-success",
  VOID: "bg-muted text-muted-foreground line-through",
}

function useRun() {
  const [pending, setPending] = React.useState<string | null>(null)
  const run = async (key: string, fn: () => Promise<{ ok: boolean; message?: string }>) => {
    setPending(key)
    try {
      const r = await fn()
      if (r.ok) toast.success(r.message ?? "Listo")
      else toast.error(r.message ?? "No se pudo")
      return r.ok
    } finally {
      setPending(null)
    }
  }
  return { pending, run }
}

export function SellersAdmin({ program, sellers, baseUrl }: { program: Program; sellers: SellerRow[]; baseUrl: string }) {
  const { pending, run } = useRun()
  const [p, setP] = React.useState(program)
  const [adding, setAdding] = React.useState(false)
  const [form, setForm] = React.useState({ name: "", email: "", phone: "", code: "" })
  const [copied, setCopied] = React.useState<string | null>(null)
  const example = Math.round((6990 * p.commissionPercent) / 100)

  return (
    <div className="space-y-6">
      {/* Reglas del programa */}
      <form
        className="space-y-4 rounded-xl border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault()
          run("program", () => saveSellerProgram(p))
        }}
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Comisión (%)" htmlFor="sp-pct">
            <Input id="sp-pct" type="number" min={1} max={100} value={p.commissionPercent} onChange={(e) => setP({ ...p, commissionPercent: Number(e.target.value) })} />
          </Field>
          <Field label="Por cuántos pagos" htmlFor="sp-pay" hint="De cada cliente">
            <Input id="sp-pay" type="number" min={1} max={120} value={p.commissionPayments} onChange={(e) => setP({ ...p, commissionPayments: Number(e.target.value) })} />
          </Field>
          <Field label="Descuento 1.er mes (%)" htmlFor="sp-disc" hint="Para el cliente">
            <Input id="sp-disc" type="number" min={0} max={90} value={p.firstMonthDiscount} onChange={(e) => setP({ ...p, firstMonthDiscount: Number(e.target.value) })} />
          </Field>
          <Field label="Espera para pagar (días)" htmlFor="sp-hold" hint="Por reembolsos">
            <Input id="sp-hold" type="number" min={0} max={120} value={p.holdDays} onChange={(e) => setP({ ...p, holdDays: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Ejemplo: si su cliente paga Pro ({formatMoney(6990)}), el vendedor gana {formatMoney(example)}, por {p.commissionPayments}{" "}
            {p.commissionPayments === 1 ? "pago" : "pagos"}. Se puede pagar {p.holdDays} días después de cada cobro.
          </p>
          <Button type="submit" variant="outline" disabled={pending !== null}>
            {pending === "program" ? <Loader2 className="animate-spin" /> : <Check />} Guardar reglas
          </Button>
        </div>
      </form>

      {/* Nuevo vendedor */}
      {adding ? (
        <form
          className="space-y-4 rounded-xl border bg-card p-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await run("create", () => createSeller(form))) {
              setForm({ name: "", email: "", phone: "", code: "" })
              setAdding(false)
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre" htmlFor="sl-name">
              <Input id="sl-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} autoFocus />
            </Field>
            <Field label="Correo" htmlFor="sl-email" hint="Con este correo entra a su portal (crea su cuenta de OrdenSimple con él).">
              <Input id="sl-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} maxLength={200} />
            </Field>
            <Field label="Teléfono (opcional)" htmlFor="sl-phone">
              <Input id="sl-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={30} />
            </Field>
            <Field label="Código (opcional)" htmlFor="sl-code" hint="Si lo dejas vacío, se arma con su nombre.">
              <Input id="sl-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} maxLength={30} placeholder="maria-soto" />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending !== null}>
              {pending === "create" ? <Loader2 className="animate-spin" /> : <UserRoundPlus />} Crear vendedor
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus /> Nuevo vendedor
        </Button>
      )}

      {sellers.length ? (
        <ul className="space-y-3">
          {sellers.map((s) => {
            const link = `${baseUrl}/v/${s.code}`
            return (
              <li key={s.id} className={cn("rounded-xl border bg-card", !s.active && "opacity-70")}>
                <div className="flex flex-wrap items-start gap-x-6 gap-y-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {s.name}
                      {!s.active ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">Desactivado</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.email}
                      {s.phone ? ` · ${s.phone}` : ""}
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(link)
                          setCopied(s.id)
                          setTimeout(() => setCopied(null), 1500)
                        } catch {}
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-dashed px-2 py-1 font-mono text-xs hover:bg-muted"
                      aria-label={`Copiar el enlace de ${s.name}`}
                    >
                      {copied === s.id ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                      {link.replace(/^https?:\/\/(www\.)?/, "")}
                    </button>
                  </div>
                  <dl className="grid grid-cols-3 gap-x-5 gap-y-1 text-sm sm:grid-cols-5">
                    {[
                      ["Clientes", String(s.clients.length)],
                      ["Pagando", String(s.paying)],
                      ["En espera", formatMoney(s.totals.pending)],
                      ["Por pagar", formatMoney(s.totals.available)],
                      ["Pagado", formatMoney(s.totals.paid)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-xs text-muted-foreground">{k}</dt>
                        <dd className="tabular font-semibold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5">
                  {s.totals.available > 0 ? (
                    <Button size="sm" onClick={() => run(`paid:${s.id}`, () => markSellerPaid(s.id))} disabled={pending !== null}>
                      {pending === `paid:${s.id}` ? <Loader2 className="animate-spin" /> : <Check />} Marcar pagado ({formatMoney(s.totals.available)})
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => run(`act:${s.id}`, () => setSellerActive(s.id, !s.active))} disabled={pending !== null}>
                    {s.active ? "Desactivar" : "Activar"}
                  </Button>
                </div>
                <details className="group border-t">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-primary">
                    <ChevronDown className="size-4 transition-transform group-open:rotate-180" /> Clientes y comisiones
                  </summary>
                  <div className="grid gap-6 px-4 pb-4 lg:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-semibold text-muted-foreground">Clientes</p>
                      {s.clients.length ? (
                        <ul className="divide-y rounded-lg border text-sm">
                          {s.clients.map((c) => (
                            <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
                              <span className="min-w-0 truncate">{c.name}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {CLIENT_LABEL[c.status]} · desde {date(c.since)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-muted-foreground">Todavía no trae clientes.</p>
                      )}
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold text-muted-foreground">Comisiones</p>
                      {s.commissions.length ? (
                        <ul className="divide-y rounded-lg border text-sm">
                          {s.commissions.map((c) => (
                            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                              <span className="min-w-0 flex-1 truncate">
                                {c.business} <span className="text-xs text-muted-foreground">· {date(c.chargedAt)}</span>
                              </span>
                              <span className="tabular text-xs text-muted-foreground">
                                {c.percent} % de {formatMoney(c.paidAmount)}
                              </span>
                              <span className="tabular font-semibold">{formatMoney(c.amount)}</span>
                              <span className={cn("rounded-full px-2 py-0.5 text-xs", STATE_CLS[c.state])} title={c.note ?? undefined}>
                                {COMMISSION_STATE_LABEL[c.state]}
                              </span>
                              {c.state === "PENDING" || c.state === "AVAILABLE" ? (
                                <button
                                  type="button"
                                  className="text-xs text-muted-foreground underline-offset-4 hover:text-destructive hover:underline"
                                  onClick={() => {
                                    const note = window.prompt("¿Por qué se anula? (por ejemplo, reembolso)", "Reembolso")
                                    if (note !== null) run(`void:${c.id}`, () => voidCommission(c.id, note))
                                  }}
                                >
                                  Anular
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-muted-foreground">Sin comisiones todavía: se generan cuando un cliente suyo paga el plan.</p>
                      )}
                    </div>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Todavía no hay vendedores. Crea el primero con su nombre y correo.</p>
      )}
    </div>
  )
}
