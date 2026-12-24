"use server"

import { after } from "next/server"
import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { formatDate, zonedTimeToUtc } from "@/lib/dates"
import { readStoreConfig } from "@/lib/store-config"
import { allowAttempt } from "@/server/rate-limit"
import { bookableDays, bookableStaff, freeSlots, getBookableBusiness } from "@/server/booking"
import { businessManagers, notifyPeople } from "@/server/push"
import type { ActionResult } from "@/server/actions/result"

// Lo que el cliente puede hacer con su reserva desde su enlace (/reserva/<código>): cambiarla o cancelarla, si el negocio
// lo permite y con la anticipación que pide. El enlace es aleatorio: solo lo tiene quien reservó.

const TOKEN_RE = /^[\w-]{16,64}$/
const OPEN = ["SCHEDULED", "CONFIRMED"] as const
const GONE = "Esta reserva ya no se puede cambiar. Escríbele al negocio."

async function load(token: string) {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return { error: "Reserva no encontrada." }
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip"
  if (!(await allowAttempt(`mi-reserva:${ip}`, 120, 60 * 60_000))) return { error: "Demasiados intentos seguidos. Espera un momento." }
  const a = await db.appointment.findUnique({
    where: { manageToken: token },
    select: { id: true, businessId: true, customerName: true, serviceName: true, staffId: true, startAt: true, endAt: true, status: true, business: { select: { storeSlug: true, storeConfig: true, timezone: true } } },
  })
  if (!a) return { error: "Reserva no encontrada." }
  const config = readStoreConfig(a.business.storeConfig)
  if (!config.bookingChanges || !OPEN.some((s) => s === a.status)) return { error: GONE }
  if (a.startAt.getTime() - config.bookingChangeHours * 3_600_000 <= Date.now()) {
    return { error: config.bookingChangeHours ? `Los cambios se hacen hasta ${config.bookingChangeHours} horas antes. Escríbele al negocio.` : GONE }
  }
  return { a }
}

async function notify(a: { id: string; businessId: string; staffId: string | null }, title: string, body: string, day: string) {
  await notifyPeople(a.businessId, [...new Set([...(await businessManagers(a.businessId)), ...(a.staffId ? [a.staffId] : [])])], { title, body, url: `/dashboard/agenda?dia=${day}`, tag: `reserva-${a.id}` })
}

export async function cancelMyBooking(token: string): Promise<ActionResult> {
  const r = await load(token)
  if (!r.a) return { ok: false, message: r.error }
  const { a } = r
  const { count } = await db.appointment.updateMany({ where: { id: a.id, status: { in: [...OPEN] }, startAt: a.startAt }, data: { status: "CANCELLED" } })
  if (!count) return { ok: false, message: GONE }
  const tz = a.business.timezone
  const when = formatDate(a.startAt, tz, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  after(() => notify(a, `Reserva cancelada: ${a.customerName}`, `${a.serviceName} · ${when}. La hora quedó libre.`, a.startAt.toISOString().slice(0, 10)))
  revalidatePath(`/reserva/${token}`)
  revalidatePath("/dashboard/agenda")
  return { ok: true, message: "Reserva cancelada" }
}

/** El negocio y su equipo se leen aparte (fuera del candado); las horas ocupadas, con el cliente que se le pase. */
async function slotsFor(a: NonNullable<Awaited<ReturnType<typeof load>>["a"]>, day: string) {
  const b = a.business.storeSlug ? await getBookableBusiness(a.business.storeSlug) : null
  if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !bookableDays(b).includes(day)) return { b, free: async () => [] }
  const staff = (await bookableStaff(b.id, b.config.bookingStaff)).map((s) => s.id)
  // Se mantiene con quién era, si esa persona sigue recibiendo reservas.
  const wanted = a.staffId && staff.includes(a.staffId) ? a.staffId : null
  const length = Math.round((a.endAt.getTime() - a.startAt.getTime()) / 60_000)
  return { b, free: (client: Parameters<typeof freeSlots>[0]) => freeSlots(client, b, day, length, staff, wanted, new Date(), a.id) }
}

export async function getMyBookingSlots(token: string, day: string): Promise<ActionResult<{ times: string[] }>> {
  const r = await load(token)
  if (!r.a) return { ok: false, message: r.error }
  const { b, free } = await slotsFor(r.a, String(day))
  if (!b) return { ok: false, message: "Este negocio no está recibiendo reservas en línea. Escríbele para cambiar tu hora." }
  return { ok: true, data: { times: (await free(db)).map((s) => s.time) } }
}

export async function rescheduleMyBooking(token: string, day: string, time: string): Promise<ActionResult> {
  const r = await load(token)
  if (!r.a) return { ok: false, message: r.error }
  const { a } = r
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))) return { ok: false, message: "Elige una hora." }
  const length = a.endAt.getTime() - a.startAt.getTime()
  const { b, free } = await slotsFor(a, String(day))
  const moved = !b ? null : await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"agenda:" + a.businessId}))`
    const slot = (await free(tx)).find((s) => s.time === time)
    if (!slot) return null
    const [y, m, d] = day.split("-").map(Number)
    const startAt = zonedTimeToUtc(y, m, d, b.timezone, Number(time.slice(0, 2)), Number(time.slice(3, 5)))
    const { count } = await tx.appointment.updateMany({
      where: { id: a.id, status: { in: [...OPEN] }, startAt: a.startAt },
      // El recordatorio se vuelve a enviar para la hora nueva.
      data: { startAt, endAt: new Date(startAt.getTime() + length), staffId: slot.staffIds[0], status: b.config.bookingAutoConfirm ? "CONFIRMED" : "SCHEDULED", remindedAt: null },
    })
    return count ? { staffId: slot.staffIds[0], startAt } : null
  })
  if (!moved) return { ok: false, message: "Alguien acaba de tomar esa hora. Elige otra, por favor." }
  const label = formatDate(moved.startAt, a.business.timezone, { weekday: "long", day: "numeric", month: "long" })
  after(() => notify({ ...a, staffId: moved.staffId }, `Cambió su hora: ${a.customerName}`, `${a.serviceName} · ahora ${label} a las ${time}`, day))
  revalidatePath(`/reserva/${token}`)
  revalidatePath("/dashboard/agenda")
  return { ok: true, message: "Tu hora quedó cambiada" }
}
