import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { MessageCircle } from "lucide-react"
import { Logo } from "@/components/app/logo"
import { Button } from "@/components/ui/button"
import { SellerCopy } from "@/components/landing/seller-copy"
import { getAppUrl } from "@/lib/app-url"
import { formatMoney } from "@/lib/currency"
import { COMMISSION_STATE_LABEL } from "@/lib/sellers"
import { cn } from "@/lib/utils"
import { getSellerPortal } from "@/server/queries/sellers"
import { getSession } from "@/server/session"

export const metadata: Metadata = { title: "Portal de vendedores", robots: { index: false } }
export const dynamic = "force-dynamic"

const date = (d: Date | null) => (d ? d.toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" }) : "")
const CLIENT = { paga: "Paga el plan", usa: "Usa la app", registrado: "Registrado" } as const

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo href="/" />
          <span className="text-sm text-muted-foreground">Portal de vendedores</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6">{children}</main>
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
  const { seller, program, clients, totals, commissions } = data
  const link = `${getAppUrl()}/v/${seller.code}`
  const share = `Hola, te recomiendo OrdenSimple para ordenar las ventas, la caja y el inventario de tu negocio desde el celular. Crea tu cuenta gratis aquí: ${link}`
  const paying = clients.filter((c) => c.status === "paga").length

  return (
    <Shell>
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Hola, {seller.name.split(" ")[0]}</h1>
        <p className="text-muted-foreground">
          Ganas el {program.commissionPercent} % de cada pago del plan de tus clientes, por sus primeros {program.commissionPayments}{" "}
          {program.commissionPayments === 1 ? "pago" : "pagos"}.
          {program.firstMonthDiscount ? ` Tus clientes tienen ${program.firstMonthDiscount} % de descuento en su primer mes.` : ""}
        </p>
      </div>

      {!seller.active ? (
        <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          Tu cuenta de vendedor está pausada: tu enlace no suma clientes nuevos. Tus comisiones ganadas se mantienen.
        </p>
      ) : null}

      <section className="grid gap-5 rounded-2xl border bg-card p-5 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">Tu enlace</p>
          <SellerCopy value={link} label="Copiar tu enlace" />
          <Button asChild size="sm" className="mt-1">
            <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener">
              <MessageCircle /> Compartir por WhatsApp
            </a>
          </Button>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Tu código</p>
          <SellerCopy value={seller.code} label="Copiar tu código" />
          <p className="text-xs text-muted-foreground">
            Si tu cliente ya tiene cuenta, que lo escriba en Tu plan, sección “¿Te atendió un vendedor?”, antes de pagar.
          </p>
        </div>
      </section>

      <div className="space-y-2">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ["Clientes", String(clients.length)],
            ["Pagando", String(paying)],
            ["En espera", formatMoney(totals.pending)],
            ["Por cobrar", formatMoney(totals.available)],
            ["Cobrado", formatMoney(totals.paid)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border bg-card p-3">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="tabular mt-1 text-lg font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">
          Cada comisión queda “En espera” {program.holdDays} días después del cobro, por si hay un reembolso, y luego pasa a “Por cobrar”.
        </p>
      </div>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="font-semibold">Tus clientes</h2>
          {clients.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {clients.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <span className="min-w-0 truncate">{c.name}</span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", c.status === "paga" ? "bg-success/12 text-success" : "bg-muted text-muted-foreground")}>
                    {CLIENT[c.status]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Todavía no tienes clientes. Comparte tu enlace para sumar el primero.</p>
          )}
        </div>
        <div className="space-y-2">
          <h2 className="font-semibold">Tus comisiones</h2>
          {commissions.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {commissions.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate">
                    {c.business} <span className="text-xs text-muted-foreground">· {date(c.chargedAt)}</span>
                  </span>
                  <span className="tabular font-semibold">{formatMoney(c.amount)}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{COMMISSION_STATE_LABEL[c.state]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Las comisiones aparecen aquí cuando un cliente tuyo paga el plan.</p>
          )}
        </div>
      </section>
    </Shell>
  )
}
