import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { BusinessLogo } from "@/components/app/business-logo"
import { WhatsAppIcon } from "@/components/landing/social-links"
import { MyBooking } from "@/components/store/my-booking"
import { StoreTheme } from "@/components/store/store-theme"
import { Button } from "@/components/ui/button"
import { durationLabel } from "@/lib/agenda"
import { formatMoney } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { db } from "@/lib/db"
import { storePath } from "@/lib/store"
import { readStoreConfig } from "@/lib/store-config"
import { whatsappLink } from "@/lib/whatsapp"
import { bookableDays, getBookableBusiness } from "@/server/booking"

// La reserva de un cliente. El enlace es aleatorio (solo lo tiene quien reservó) y la página no aparece en buscadores.

export const metadata: Metadata = { title: "Tu reserva", robots: { index: false, follow: false }, referrer: "no-referrer" }

const STATUS = { SCHEDULED: "Reservada, por confirmar", CONFIRMED: "Confirmada", ARRIVED: "Ya llegaste", DONE: "Atendida", NO_SHOW: "No asististe", CANCELLED: "Cancelada" } as const

export default async function MyBookingPage({ params }: PageProps<"/reserva/[token]">) {
  const { token } = await params
  if (!/^[\w-]{16,64}$/.test(token)) notFound()
  const a = await db.appointment.findUnique({
    where: { manageToken: token },
    select: {
      id: true,
      serviceName: true,
      price: true,
      startAt: true,
      endAt: true,
      status: true,
      staff: { select: { name: true } },
      business: { select: { id: true, name: true, currency: true, timezone: true, logoUpdatedAt: true, storeConfig: true, storeSlug: true, storeEnabled: true, storeWhatsapp: true } },
    },
  })
  if (!a) notFound()
  const b = a.business
  const config = readStoreConfig(b.storeConfig)
  // eslint-disable-next-line react-hooks/purity -- se calcula en el servidor en cada visita
  const left = a.startAt.getTime() - Date.now()
  const alive = (a.status === "SCHEDULED" || a.status === "CONFIRMED") && left > 0
  const canChange = alive && config.bookingChanges && left > config.bookingChangeHours * 3_600_000
  const open = canChange && b.storeSlug ? await getBookableBusiness(b.storeSlug) : null
  const code = a.id.slice(-5).toUpperCase()
  const rows = [
    ["Servicio", a.serviceName],
    ["Duración", durationLabel(Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000))],
    ...(a.staff ? [["Con", a.staff.name.split(" ")[0]]] : []),
    ["Precio", formatMoney(a.price, b.currency)],
    ...(config.address ? [["Dónde", config.address]] : []),
    ["Número", code],
  ]
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <StoreTheme config={config} />
      <header className="bg-[var(--brand)] text-[var(--brand-foreground)]">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-4">
          <BusinessLogo businessId={b.id} name={b.name} logoUpdatedAt={b.logoUpdatedAt} className="size-11 rounded-md bg-white" />
          <p className="min-w-0 truncate text-xl [font-family:var(--store-font)]">{b.name}</p>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        <div>
          <p className={a.status === "CANCELLED" ? "font-semibold text-destructive" : "font-semibold text-primary"}>{STATUS[a.status]}</p>
          <h1 className="mt-1 text-3xl leading-tight text-balance [font-family:var(--store-font)] first-letter:uppercase sm:text-4xl">
            {formatDate(a.startAt, b.timezone, { weekday: "long", day: "numeric", month: "long" })} a las {formatDate(a.startAt, b.timezone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
          </h1>
        </div>
        <dl className="border-t">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-6 border-b py-2.5 text-sm">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {canChange ? <MyBooking token={token} days={open ? bookableDays(open) : []} /> : null}
        {alive && !canChange && config.bookingChanges ? <p className="text-sm text-muted-foreground">Los cambios se hacen hasta {config.bookingChangeHours} horas antes. Si no puedes venir, escríbele al negocio.</p> : null}
        <div className="grid gap-2">
          {b.storeWhatsapp ? (
            <Button asChild size="lg" className="h-12 bg-[#25D366] text-[#06301a] hover:bg-[#1fb757]">
              <a href={whatsappLink(b.storeWhatsapp, `¡Hola, ${b.name}! Te escribo por mi reserva n.º ${code}.`)} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="size-5" />
                Escribir por WhatsApp
              </a>
            </Button>
          ) : null}
          {b.storeEnabled && b.storeSlug ? (
            <Button asChild variant="outline" size="lg" className="h-12">
              <a href={`${storePath(b.storeSlug)}?ver=reservas`}>{alive ? "Volver a la tienda" : "Reservar otra hora"}</a>
            </Button>
          ) : null}
        </div>
      </main>
      <footer className="pb-10 text-center text-xs text-muted-foreground">
        <Link href="/?utm_source=reserva" target="_blank" className="hover:underline">
          Hecho con OrdenSimple
        </Link>
      </footer>
    </div>
  )
}
