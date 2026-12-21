"use client"

import * as React from "react"
import { CalendarCheck, CheckCircle2, Clock, Loader2, UserRound } from "lucide-react"
import { WhatsAppIcon } from "@/components/landing/social-links"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { durationLabel } from "@/lib/agenda"
import { formatMoney } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { whatsappLink } from "@/lib/whatsapp"
import { createBooking, getBookingSlots } from "@/server/actions/booking"

type Service = { id: string; name: string; price: number; durationMin: number; description?: string | null }
type Staff = { id: string; name: string }
type Done = { code: string; manage: string; confirmed: boolean; serviceName: string; staffName: string | null; dayLabel: string; time: string; whatsapp: string; businessName: string }

const dayChip = (day: string, today: string) => {
  const d = new Date(`${day}T12:00:00Z`)
  const tomorrow = new Date(`${today}T12:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const top = day === today ? "Hoy" : day === tomorrow.toISOString().slice(0, 10) ? "Mañana" : new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "short" }).format(d).replace(".", "")
  return { top, num: d.getUTCDate(), month: new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", month: "short" }).format(d).replace(".", "") }
}

/** Reserva tu hora: el cliente elige servicio, profesional, día y hora, y deja su nombre y teléfono. */
export function BookingFlow({
  slug,
  businessName,
  currency,
  services,
  staff,
  days,
  today,
  preview = false,
  changeHours = null,
}: {
  preview?: boolean
  /** Hasta cuántas horas antes puede cambiar o cancelar su hora desde su enlace (null: no se puede). */
  changeHours?: number | null
  slug: string
  businessName: string
  currency: string
  services: Service[]
  staff: Staff[]
  days: string[]
  today: string
}) {
  const money = (n: number) => formatMoney(n, currency)
  const [service, setService] = React.useState<Service | null>(services.length === 1 ? services[0] : null)
  const [staffId, setStaffId] = React.useState<string | null>(null)
  const [day, setDay] = React.useState<string | null>(null)
  const [times, setTimes] = React.useState<string[] | null>(null)
  const [loadingTimes, setLoadingTimes] = React.useState(false)
  const [time, setTime] = React.useState<string | null>(null)
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [note, setNote] = React.useState("")
  const [website, setWebsite] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<Done | null>(null)
  const [pending, startTransition] = React.useTransition()
  const formRef = React.useRef<HTMLDivElement>(null)

  async function loadTimes(nextDay: string, s = service, who = staffId) {
    setDay(nextDay)
    setTime(null)
    setTimes(null)
    if (!s) return
    setLoadingTimes(true)
    const r = await getBookingSlots({ slug, productId: s.id, staffId: who, day: nextDay })
    setLoadingTimes(false)
    if (!r.ok || !r.data) return setError(r.message ?? "No pudimos ver las horas.")
    setError(null)
    setTimes(r.data.times)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!service || !day || !time) return
    if (preview) return setError("Esto es la vista previa: aquí no se guardan reservas.")
    setError(null)
    startTransition(async () => {
      const r = await createBooking({ slug, productId: service.id, staffId, day, time, customerName: name, customerPhone: phone, note: note || undefined, website: website || undefined })
      if (!r.ok || !r.data) {
        setError(r.message ?? "No se pudo reservar.")
        // Si la hora se ocupó, se muestran las que quedan.
        if (day) void loadTimes(day)
        return
      }
      setDone(r.data)
    })
  }

  if (done) {
    const text = [
      `¡Hola, ${done.businessName}! Reservé una hora (n.º ${done.code}):`,
      "",
      `${done.serviceName}`,
      `${done.dayLabel.charAt(0).toUpperCase() + done.dayLabel.slice(1)}`,
      `${done.time} hrs`,
      done.staffName ? `Con ${done.staffName}` : null,
      "",
      `A nombre de: ${name.trim()}`,
      `Mi reserva: ${window.location.origin}/reserva/${done.manage}`,
    ]
      .filter((l) => l !== null)
      .join("\n")
    return (
      <section className="space-y-4 border-t-4 border-[var(--brand)] bg-[var(--brand-soft)] p-6">
        <CheckCircle2 className="size-10 text-primary" />
        <div className="space-y-1">
          <h2 className="text-2xl [font-family:var(--store-font)]">{done.confirmed ? "Tu hora está confirmada" : "Tu hora quedó reservada"}</h2>
          <p className="text-sm text-muted-foreground">
            {done.serviceName} · <span className="first-letter:uppercase">{done.dayLabel}</span> a las {done.time}
            {done.staffName ? ` · con ${done.staffName}` : ""}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{done.confirmed ? "Si quieres, avísale por WhatsApp:" : `Avísale a ${done.businessName} por WhatsApp para que te confirme:`}</p>
        <Button asChild size="lg" className="h-12 w-full bg-[#25D366] text-[#06301a] hover:bg-[#1fb757]">
          <a href={whatsappLink(done.whatsapp, text)} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon className="size-5" />
            Avisar por WhatsApp
          </a>
        </Button>
        <Button asChild variant="outline" size="lg" className="h-12 w-full">
          <a href={`/reserva/${done.manage}`}>{changeHours === null ? "Ver mi reserva" : "Ver, cambiar o cancelar mi hora"}</a>
        </Button>
      </section>
    )
  }

  const step = (n: number, title: string, children: React.ReactNode, enabled = true) => (
    <div className={cn("space-y-3", !enabled && "pointer-events-none opacity-40")} aria-disabled={!enabled}>
      <h3 className="text-lg font-semibold">
        {n}. {title}
      </h3>
      {children}
    </div>
  )

  return (
    <section className="space-y-8" aria-labelledby="reserva-titulo">
      <h2 id="reserva-titulo" className="text-3xl leading-tight [font-family:var(--store-font)]">
        Reserva tu hora
      </h2>

      {step(
        1,
        "¿Qué servicio quieres?",
        <ul className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  setService(s)
                  if (day) void loadTimes(day, s)
                }}
                aria-pressed={service?.id === s.id}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-md border p-3.5 text-left transition-colors",
                  service?.id === s.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted",
                )}
              >
                <span className="min-w-0">
                  <span className="block font-medium">{s.name}</span>
                  {s.description ? <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted-foreground">{s.description}</span> : null}
                  <span className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                    <Clock className="size-3" />
                    {durationLabel(s.durationMin)}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold">{money(s.price)}</span>
              </button>
            </li>
          ))}
        </ul>,
      )}

      {staff.length > 1
        ? step(
            2,
            "¿Con quién?",
            <div className="flex flex-wrap gap-2">
              {[{ id: null as string | null, name: "Cualquiera" }, ...staff].map((s) => (
                <button
                  key={s.id ?? "cualquiera"}
                  type="button"
                  onClick={() => {
                    setStaffId(s.id)
                    if (day) void loadTimes(day, service, s.id)
                  }}
                  aria-pressed={staffId === s.id}
                  className={cn(
                    "flex items-center gap-1.5 min-h-10 rounded-md border px-3.5 py-2 text-sm",
                    staffId === s.id ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted",
                  )}
                >
                  <UserRound className="size-3.5" />
                  {s.name}
                </button>
              ))}
            </div>,
            Boolean(service),
          )
        : null}

      {step(
        staff.length > 1 ? 3 : 2,
        "¿Qué día y a qué hora?",
        <div className="space-y-3">
          {days.length ? (
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6">
              {days.map((d) => {
                const c = dayChip(d, today)
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => void loadTimes(d)}
                    aria-pressed={day === d}
                    className={cn(
                      "flex min-w-16 shrink-0 flex-col items-center rounded-md border px-2 py-2 text-xs capitalize",
                      day === d ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]" : "hover:bg-muted",
                    )}
                  >
                    <span>{c.top}</span>
                    <span className="text-base font-semibold">{c.num}</span>
                    <span className={day === d ? "opacity-80" : "text-muted-foreground"}>{c.month}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Por ahora no hay días disponibles.</p>
          )}
          {loadingTimes ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Buscando horas libres…
            </p>
          ) : times ? (
            times.length ? (
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {times.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTime(t)
                      setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50)
                    }}
                    aria-pressed={time === t}
                    className={cn(
                      "tabular min-h-11 rounded-md border py-2 text-sm font-medium",
                      time === t ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]" : "hover:border-primary/50 hover:bg-primary/5",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">No quedan horas libres ese día. Prueba con otro.</p>
            )
          ) : null}
        </div>,
        Boolean(service),
      )}

      <div ref={formRef} className="scroll-mt-4">
        {step(
          staff.length > 1 ? 4 : 3,
          "Tus datos",
          <form onSubmit={submit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" aria-label="Tu nombre" required minLength={2} maxLength={60} autoComplete="name" className="h-11" />
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Tu teléfono (WhatsApp)" aria-label="Tu teléfono" required inputMode="tel" maxLength={20} autoComplete="tel" className="h-11" />
            </div>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comentario (opcional)" aria-label="Comentario" maxLength={200} className="h-11" />
            {/* Campo trampa para robots (las personas no lo ven). */}
            <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
            {service && day && time ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 border-l-4 border-[var(--brand)] bg-[var(--brand-soft)] px-4 py-3 text-sm">
                <dt>Servicio</dt>
                <dd className="font-medium">
                  {service.name}, {durationLabel(service.durationMin)}
                </dd>
                <dt>Cuándo</dt>
                <dd className="font-medium first-letter:uppercase">
                  {new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`))} a las {time}
                </dd>
                {staffId ? (
                  <>
                    <dt>Con</dt>
                    <dd className="font-medium">{staff.find((s) => s.id === staffId)?.name}</dd>
                  </>
                ) : null}
                <dt>Precio</dt>
                <dd className="tabular font-medium">{money(service.price)}</dd>
              </dl>
            ) : null}
            {error ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" size="lg" className="h-12 w-full rounded-md bg-[var(--brand)] text-base text-[var(--brand-foreground)] hover:bg-[var(--brand)] hover:opacity-90" disabled={pending || !service || !day || !time}>
              {pending ? <Loader2 className="animate-spin" /> : <CalendarCheck />}
              {service && day && time ? "Reservar esta hora" : "Elige servicio, día y hora"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">Al reservar, {businessName} recibe tu nombre y teléfono para confirmarte la hora.{changeHours === null ? "" : changeHours ? ` Puedes cambiarla o cancelarla hasta ${changeHours} horas antes.` : " Puedes cambiarla o cancelarla cuando quieras."}</p>
          </form>,
          Boolean(service && day && time),
        )}
      </div>
    </section>
  )
}
