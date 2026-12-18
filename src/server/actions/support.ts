"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getAppUrl } from "@/lib/app-url"
import { db } from "@/lib/db"
import { sendEmail } from "@/lib/email"
import { supportReplyEmail } from "@/lib/email-templates"
import { TICKET_TOPICS, topicLabel, type TicketTopic } from "@/lib/support"
import { idSchema } from "@/lib/validations"
import { requireAdmin } from "@/server/admin"
import { ownerEmails } from "@/server/admin-emails"
import { audited } from "@/server/audit"
import { sendPush } from "@/server/push"
import { allowAttempt } from "@/server/rate-limit"
import { requireBusiness } from "@/server/session"
import { ticketScope } from "@/server/support"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const bodySchema = z.string().trim().min(5, "Cuéntanos un poco más").max(3000, "Máximo 3.000 caracteres")
const ticketSchema = z.object({
  topic: z.enum(TICKET_TOPICS.map((t) => t.value) as [TicketTopic, ...TicketTopic[]], "Elige de qué se trata"),
  subject: z.string().trim().min(3, "Escribe un título corto").max(120, "Máximo 120 caracteres"),
  body: bodySchema,
})
const messageSchema = z.object({ id: idSchema, body: bodySchema })

const TOO_MANY = "Enviaste varios mensajes seguidos. Espera unos minutos."
const allowed = (userId: string) => allowAttempt(`soporte:${userId}`, 10, 60 * 60_000)

/** Le avisa al equipo por correo. Si el correo falla no se frena a la persona: la consulta ya quedó en el panel. */
async function notifyTeam(subject: string, businessName: string, body: string) {
  const text = `${businessName} escribió por Soporte.\n\n${subject}\n\n${body}\n\nResponde en: ${getAppUrl()}/admin/soporte`
  await Promise.all(ownerEmails().map((to) => sendEmail({ to, subject: `Soporte: ${subject}`, text }).catch((e) => console.error("[soporte] correo al equipo", e))))
}

export async function createTicket(input: z.input<typeof ticketSchema>): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = ticketSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    if (!(await allowed(ctx.user.id))) return { ok: false, message: TOO_MANY }
    const { topic, subject, body } = parsed.data
    await db.supportTicket.create({ data: { businessId: ctx.businessId, userId: ctx.user.id, topic, subject, messages: { create: { body, authorName: ctx.user.name } } } })
    await notifyTeam(`${subject} (${topicLabel(topic)})`, ctx.business.name, body)
    revalidatePath("/dashboard/ayuda")
    return { ok: true, message: "Recibimos tu mensaje. Te avisaremos cuando respondamos." }
  } catch (error) {
    return toActionError(error)
  }
}

export async function replyTicket(id: string, body: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = messageSchema.safeParse({ id, body })
  if (!parsed.success) return validationError(parsed.error)
  try {
    const ticket = await db.supportTicket.findFirst({ where: { id: parsed.data.id, ...ticketScope(ctx) }, select: { id: true, subject: true } })
    if (!ticket) return { ok: false, message: "No encontramos esa consulta." }
    if (!(await allowed(ctx.user.id))) return { ok: false, message: TOO_MANY }
    await db.supportTicket.update({
      where: { id: ticket.id },
      data: { status: "OPEN", lastMessageAt: new Date(), messages: { create: { body: parsed.data.body, authorName: ctx.user.name } } },
    })
    await notifyTeam(ticket.subject, ctx.business.name, parsed.data.body)
    revalidatePath("/dashboard/ayuda")
    return { ok: true, message: "Mensaje enviado" }
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Equipo de OrdenSimple ──────────────────────────────────────────────────

export async function answerTicket(id: string, body: string): Promise<ActionResult> {
  await requireAdmin()
  const parsed = messageSchema.safeParse({ id, body })
  if (!parsed.success) return validationError(parsed.error)
  try {
    const ticket = await db.supportTicket.findUnique({
      where: { id: parsed.data.id },
      select: { id: true, subject: true, businessId: true, business: { select: { name: true } }, user: { select: { id: true, name: true, email: true } } },
    })
    if (!ticket) return { ok: false, message: "Esa consulta ya no existe." }
    await db.supportTicket.update({
      where: { id: ticket.id },
      data: { status: "ANSWERED", lastMessageAt: new Date(), messages: { create: { body: parsed.data.body, authorName: "OrdenSimple", fromTeam: true } } },
    })
    let mailed = true
    if (ticket.user) {
      const url = "/dashboard/ayuda"
      await db.notification.create({ data: { businessId: ticket.businessId, userId: ticket.user.id, type: "SYSTEM", title: "Respondimos tu consulta", body: ticket.subject, url } })
      await sendPush([ticket.user.id], { title: "Respondimos tu consulta", body: ticket.subject, url, tag: `soporte-${ticket.id}` })
      await sendEmail({ to: ticket.user.email, ...supportReplyEmail({ name: ticket.user.name, subject: ticket.subject, body: parsed.data.body }) }).catch((e) => {
        mailed = false
        console.error("[soporte] correo de respuesta", e)
      })
    }
    revalidatePath("/admin", "layout")
    return audited("Respondió una consulta", { ok: true, message: mailed ? "Respuesta enviada" : "Respuesta guardada, pero el correo no salió" }, `${ticket.business.name}: ${ticket.subject}`)
  } catch (error) {
    return toActionError(error)
  }
}

export async function closeTicket(id: string): Promise<ActionResult> {
  await requireAdmin()
  const parsed = idSchema.safeParse(id)
  if (!parsed.success) return { ok: false, message: "Esa consulta ya no existe." }
  try {
    const t = await db.supportTicket.update({ where: { id: parsed.data }, data: { status: "CLOSED" }, select: { subject: true, business: { select: { name: true } } } })
    revalidatePath("/admin", "layout")
    return audited("Cerró una consulta", { ok: true, message: "Consulta cerrada" }, `${t.business.name}: ${t.subject}`)
  } catch (error) {
    return toActionError(error)
  }
}
