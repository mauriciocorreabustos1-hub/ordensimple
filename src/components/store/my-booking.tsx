"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cancelMyBooking, getMyBookingSlots, rescheduleMyBooking } from "@/server/actions/my-booking"

const long = (day: string) => new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`))

/** Cambiar o cancelar una reserva desde el enlace del cliente. */
export function MyBooking({ token, days }: { token: string; days: string[] }) {
  const router = useRouter()
  const [mode, setMode] = React.useState<"cambiar" | "cancelar" | null>(null)
  const [day, setDay] = React.useState("")
  const [times, setTimes] = React.useState<string[] | null>(null)
  const [time, setTime] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const wanted = React.useRef("")

  const load = (next: string) => {
    wanted.current = next
    setDay(next)
    setTime("")
    setTimes(null)
    setError(null)
    if (!next) return
    startTransition(async () => {
      const r = await getMyBookingSlots(token, next)
      // Si mientras tanto eligió otro día, esta respuesta ya no sirve.
      if (wanted.current !== next) return
      if (r.ok && r.data) setTimes(r.data.times)
      else setError(r.message ?? "No pudimos ver las horas.")
    })
  }
  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const r = await action()
      if (!r.ok) {
        if (mode === "cambiar") load(day)
        return setError(r.message ?? "No se pudo guardar.")
      }
      toast.success(r.message)
      setError(null)
      setMode(null)
      router.refresh()
    })

  return (
    <div className="space-y-4">
      {mode === null ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {days.length ? (
            <Button variant="outline" size="lg" className="h-12" onClick={() => setMode("cambiar")}>
              Cambiar la hora
            </Button>
          ) : null}
          <Button variant="outline" size="lg" className="h-12" onClick={() => setMode("cancelar")}>
            Cancelar la reserva
          </Button>
        </div>
      ) : null}
      {mode === "cambiar" ? (
        <div className="space-y-4 border-l-4 border-[var(--brand)] bg-[var(--brand-soft)] p-4">
          <div className="space-y-1.5">
            <label htmlFor="nuevo-dia" className="text-sm font-semibold">
              Nuevo día
            </label>
            <select id="nuevo-dia" value={day} onChange={(e) => load(e.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-base">
              <option value="">Elige un día</option>
              {days.map((d) => (
                <option key={d} value={d}>
                  {long(d)}
                </option>
              ))}
            </select>
          </div>
          {times ? (
            times.length ? (
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {times.map((t) => (
                  <button key={t} type="button" aria-pressed={time === t} onClick={() => setTime(t)} className={`tabular min-h-11 rounded-md border text-sm font-medium ${time === t ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-foreground)]" : "bg-background"}`}>
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm">No quedan horas libres ese día. Prueba con otro.</p>
            )
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" disabled={pending || !time} onClick={() => run(() => rescheduleMyBooking(token, day, time))}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Guardar la nueva hora
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setMode(null)} disabled={pending}>
              Volver
            </Button>
          </div>
        </div>
      ) : null}
      {mode === "cancelar" ? (
        <div className="space-y-3 border-l-4 border-destructive bg-destructive/5 p-4">
          <p className="font-semibold">¿Cancelar tu reserva? La hora queda libre para otra persona.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" className="h-11" disabled={pending} onClick={() => run(() => cancelMyBooking(token))}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Sí, cancelar
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setMode(null)} disabled={pending}>
              No, mantenerla
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
