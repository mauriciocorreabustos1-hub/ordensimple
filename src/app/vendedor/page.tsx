import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import QRCode from "qrcode"
import { ChevronDown } from "lucide-react"
import { Logo } from "@/components/app/logo"
import { SignOutButton } from "@/components/app/user-menu"
import { Button } from "@/components/ui/button"
import { SellerShareKit } from "@/components/landing/seller-share-kit"
import { getAppUrl } from "@/lib/app-url"
import { formatMoney } from "@/lib/currency"
import { COMMISSION_STATE_LABEL, type CommissionState } from "@/lib/sellers"
import { cn } from "@/lib/utils"
import { getSellerPortal } from "@/server/queries/sellers"
import { getSession } from "@/server/session"

export const metadata: Metadata = { title: "Portal de vendedores", robots: { index: false } }
export const dynamic = "force-dynamic"

const TZ = "America/Santiago"
const shortDate = (d: Date | null) => (d ? d.toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: TZ }).replace(".", "") : "")
const longDate = (d: Date | null) => (d ? d.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }) : "")
const STATE_CLS: Record<CommissionState, string> = {
  PENDING: "bg-muted text-muted-foreground",
  AVAILABLE: "bg-warning/15 text-foreground",
  PAID: "bg-success/12 text-success",
  VOID: "bg-muted text-muted-foreground line-through",
}

function Shell({ name, children }: { name?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="flex items-center gap-3">
            <Logo href="/" />
            <span className="hidden rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground sm:inline">Vendedores</span>
          </span>
          <span className="flex items-center gap-2 text-sm">
            {name ? <span className="hidden text-muted-foreground sm:inline">{name}</span> : null}
            <SignOutButton compact />
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  )
}

/** Una línea de la boleta: concepto, puntos y monto. */
function Line({ label, value, hint, strong, muted }: { label: string; value: string; hint?: string; strong?: boolean; muted?: boolean }) {
  return (
    <div>
      <p className={cn("flex items-baseline", strong && "text-base font-semibold", muted && "text-[#5b6b66]")}>
        <span>{label}</span>
        <span className="mx-2 flex-1 -translate-y-[3px] border-b border-dotted border-[#13201c]/30" />
        <span className="tabular">{value}</span>
      </p>
      {hint ? <p className="text-[11px] text-[#5b6b66]">{hint}</p> : null}
    </div>
  )
}

export default async function SellerPortalPage() {
  const session = await getSession()
  if (!session) redirect("/login?next=/vendedor")
  // El correo tiene que estar confirmado: así nadie entra creando una cuenta con el correo de un vendedor.
  if (!session.user.emailVerified) {
    return (
      <Shell>
        <p className="rounded-xl border p-4">Confirma tu correo para entrar al portal de vendedores. Te enviamos el enlace al registrarte.</p>
      </Shell>
    )
  }
  const data = await getSellerPortal(session.user.email)
  if (!data) {
    return (
      <Shell>
        <div className="space-y-3 rounded-xl border p-5">
          <h1 className="text-xl font-semibold">Esta cuenta no es de un vendedor</h1>
          <p className="text-muted-foreground">
            Entraste como {session.user.email}. Si eres vendedor de OrdenSimple, entra con el correo que nos diste o escríbenos a contacto@ordensimple.cl.
          </p>
          <Button asChild variant="outline">
            <Link href="/dashboard">Ir a mi negocio</Link>
          </Button>
        </div>
      </Shell>
    )
  }

  const { seller, program, clients, totals, nextRelease, upcoming, months, payouts, commissions } = data
  const link = `${getAppUrl()}/v/${seller.code}`
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 600, errorCorrectionLevel: "M" })
  const using = clients.filter((c) => c.status !== "registrado").length
  const paying = clients.filter((c) => c.status === "paga").length
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "")
  const maxMonth = Math.max(1, ...months.map((m) => m.amount))
  const perClient = Math.round((6990 * program.commissionPercent) / 100)

  return (
    <Shell name={seller.name}>
      {!seller.active ? (
        <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          Tu cuenta de vendedor está pausada: tu enlace no suma clientes nuevos. Tus comisiones ganadas se mantienen.
        </p>
      ) : null}

      {/* Lo primero: cuánto ganó (como una boleta) y con qué vende. */}
      <section className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-5">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Hola, {seller.name.split(" ")[0]}</h1>
            <p className="text-pretty text-muted-foreground">
              Ganas el {program.commissionPercent} % de cada pago del plan de tus clientes, por sus primeros {program.commissionPayments}{" "}
              {program.commissionPayments === 1 ? "pago" : "pagos"}: unos {formatMoney(perClient)} al mes por cada cliente en Pro.
            </p>
          </div>
          <div className="mx-auto w-full max-w-sm drop-shadow-xl lg:mx-0">
            <div className="receipt-edge bg-[#fbfaf6] px-6 pt-6 pb-9 font-mono text-[13px] text-[#13201c]">
              <div className="text-center">
                <p className="text-sm font-semibold">Tus comisiones</p>
                <p className="text-[11px] text-[#5b6b66]">
                  {seller.code} · al {shortDate(new Date())}
                </p>
              </div>
              <div className="my-4 space-y-2.5 border-y border-dashed border-[#13201c]/25 py-4">
                <Line label="Por cobrar" value={formatMoney(totals.available)} strong />
                <Line
                  label="En espera"
                  value={formatMoney(totals.pending)}
                  muted
                  hint={nextRelease ? `Se liberan ${formatMoney(nextRelease.amount)} el ${shortDate(nextRelease.date)}` : `Cada pago espera ${program.holdDays} días`}
                />
                <Line label="Próximos cobros" value={formatMoney(upcoming)} muted hint="Si tus clientes pagan su próximo mes" />
              </div>
              <Line label="Cobrado en total" value={formatMoney(totals.paid)} strong />
              {totals.available > 0 ? (
                <p className="mt-5 flex justify-center">
                  <span className="rounded border-2 border-[#007653] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[#007653]">LISTO PARA COBRAR</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">Comparte y suma clientes</h2>
          <SellerShareKit link={link} code={seller.code} qr={qr} discount={program.firstMonthDiscount} />
        </div>
      </section>

      {/* El embudo: de registrarse a pagar. */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Tus clientes, paso a paso</h2>
        <ol className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { n: clients.length, label: "Se registraron", hint: "Con tu enlace o tu código" },
            { n: using, label: "Usan la app", hint: clients.length ? `${pct(using, clients.length)} de los registrados` : "Ya anotaron ventas" },
            { n: paying, label: "Pagan el plan", hint: using ? `${pct(paying, using)} de los que la usan` : "Aquí está tu comisión" },
          ].map((s, i) => (
            <li key={s.label} className="relative rounded-2xl border bg-card p-3 sm:p-4">
              <span className="tabular text-[11px] font-medium text-muted-foreground sm:text-xs">Paso {i + 1}</span>
              <p className="tabular mt-1 font-display text-2xl font-semibold sm:text-3xl">{s.n}</p>
              <p className="text-sm leading-tight font-medium sm:text-base">{s.label}</p>
              <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground sm:text-xs">{s.hint}</p>
            </li>
          ))}
        </ol>
        {clients.length > paying ? (
          <p className="text-sm text-pretty text-muted-foreground">
            Consejo: a quienes se registraron y no pagan, escríbeles para ayudarlos a anotar su primera venta o a configurar su negocio. Los que usan la app son los que pagan.
          </p>
        ) : null}
      </section>

      {/* Ganancias por mes y pagos recibidos. */}
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">Lo que ganaste por mes</h2>
          <div className="flex h-40 items-end gap-2" role="img" aria-label={months.map((m) => `${m.label}: ${formatMoney(m.amount)}`).join(", ")}>
            {months.map((m) => (
              <div key={m.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className="tabular text-[11px] text-muted-foreground">{m.amount ? formatMoney(m.amount, "CLP", { compact: true }) : ""}</span>
                <div className="w-full max-w-12 rounded-t-md bg-primary/80" style={{ height: `${Math.max(m.amount ? 6 : 2, (m.amount / maxMonth) * 100)}%`, opacity: m.amount ? 1 : 0.25 }} />
                <span className="text-xs text-muted-foreground capitalize">{m.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">Pagos que recibiste</h2>
          {payouts.length ? (
            <ul className="divide-y text-sm">
              {payouts.map((p) => (
                <li key={p.date.toISOString()} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {longDate(p.date)}{" "}
                    <span className="text-xs text-muted-foreground">
                      · {p.count} {p.count === 1 ? "comisión" : "comisiones"}
                    </span>
                  </span>
                  <span className="tabular font-semibold">{formatMoney(p.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-pretty text-muted-foreground">
              Todavía no hay pagos. Cuando una comisión pasa a “Por cobrar”, OrdenSimple te la transfiere y aparece aquí.
            </p>
          )}
        </div>
      </section>

      {/* Cada cliente con su detalle. */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Tus clientes</h2>
        {clients.length ? (
          <ul className="divide-y rounded-2xl border bg-card">
            {clients.map((c) => (
              <li key={c.id} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="truncate">{c.name}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-normal",
                        c.status === "paga" ? "bg-success/12 text-success" : c.status === "usa" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {c.status === "paga" ? (c.paused ? "Plan en pausa" : `Paga ${c.planName === "BUSINESS" ? "Empresa" : "Pro"}`) : c.status === "usa" ? "Usa la app" : "Registrado"}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Desde el {shortDate(c.since)}
                    {c.payments ? ` · ${c.payments} de ${program.commissionPayments} pagos con comisión` : ""}
                  </p>
                  {c.payments ? (
                    <div className="h-1.5 w-full max-w-60 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (c.payments / program.commissionPayments) * 100)}%` }} />
                    </div>
                  ) : null}
                </div>
                <div className="text-sm sm:text-right">
                  <p>
                    <span className="text-muted-foreground">Te ha dejado </span>
                    <span className="tabular font-semibold">{formatMoney(c.earned)}</span>
                  </p>
                  {c.nextPaymentAt && c.nextAmount ? (
                    <p className="text-xs text-muted-foreground">
                      Próximo cobro el {shortDate(c.nextPaymentAt)}: +{formatMoney(c.nextAmount)}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">
            Todavía no tienes clientes. Envía tu enlace por WhatsApp o muestra tu QR en el próximo negocio que visites.
          </p>
        )}
      </section>

      {/* Detalle de cada comisión. */}
      {commissions.length ? (
        <details className="group rounded-2xl border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 font-semibold">
            Detalle de tus comisiones ({commissions.length})
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="divide-y border-t text-sm">
            {commissions.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate">
                  {c.business} <span className="text-xs text-muted-foreground">· cobro del {shortDate(c.chargedAt)}</span>
                </span>
                <span className="tabular text-xs text-muted-foreground">
                  {c.percent} % de {formatMoney(c.paidAmount)}
                </span>
                <span className="tabular font-semibold">{formatMoney(c.amount)}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-xs", STATE_CLS[c.state])}>
                  {c.state === "PENDING" ? `Se libera el ${shortDate(c.availableAt)}` : COMMISSION_STATE_LABEL[c.state]}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* Dudas del vendedor. */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Preguntas frecuentes</h2>
        <div className="divide-y rounded-2xl border bg-card">
          {[
            {
              q: "¿Cuándo gano una comisión?",
              a: `Cuando un cliente tuyo paga el plan Pro o Empresa. Ganas el ${program.commissionPercent} % de cada pago, por sus primeros ${program.commissionPayments} pagos. Registrarse o usar el plan Gratis no genera comisión.`,
            },
            {
              q: "¿Cuándo me pagan?",
              a: `Cada comisión queda en espera ${program.holdDays} días después del cobro, por si el cliente pide un reembolso. Después pasa a “Por cobrar” y OrdenSimple te la transfiere. Los pagos aparecen en “Pagos que recibiste”.`,
            },
            {
              q: "¿Cómo queda un cliente a mi nombre?",
              a: "Si se registra desde tu enlace o tu QR (aunque lo haga días después), o si escribe tu código en Tu plan, sección “¿Te atendió un vendedor?”, antes de pagar por primera vez.",
            },
            {
              q: "¿Qué gana mi cliente?",
              a: program.firstMonthDiscount
                ? `Un ${program.firstMonthDiscount} % de descuento en su primer mes de Pro o Empresa. Después paga el precio normal, y tu comisión se calcula sobre lo que realmente pagó.`
                : "Se registra gratis y puede usar el plan Gratis sin límite de tiempo.",
            },
            {
              q: "¿Qué pasa si mi cliente cancela?",
              a: "Dejas de ganar desde el mes siguiente, pero conservas todo lo que ya ganaste. Si vuelve a pagar, vuelves a ganar mientras no complete sus pagos con comisión.",
            },
            {
              q: "¿Puedo entrar a la cuenta de mi cliente?",
              a: "No con su contraseña. Si necesitas ayudarlo a configurar, que te invite a su equipo desde Configuración, sección Equipo, y que te quite cuando terminen.",
            },
          ].map((f) => (
            <details key={f.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-medium">
                {f.q}
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="px-4 pb-4 text-sm text-pretty text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          ¿Otra duda? Escríbenos a{" "}
          <a href="mailto:contacto@ordensimple.cl" className="text-primary underline-offset-4 hover:underline">
            contacto@ordensimple.cl
          </a>
          .
        </p>
      </section>
    </Shell>
  )
}
