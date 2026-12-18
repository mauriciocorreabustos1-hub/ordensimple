"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { ANNOUNCEMENT_ACTIVITY, ANNOUNCEMENT_PLANS, type AnnouncementActivity, type AnnouncementPlan } from "@/lib/support"
import { idSchema } from "@/lib/validations"
import { requireAdmin } from "@/server/admin"
import { segmentPeople } from "@/server/announcements"
import { audited } from "@/server/audit"
import { sendPush } from "@/server/push"
import { CAMPAIGN_RUBROS } from "@/server/queries/campaigns"
import { requireUser } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const segmentSchema = z.object({
  plan: z.enum(Object.keys(ANNOUNCEMENT_PLANS) as [AnnouncementPlan, ...AnnouncementPlan[]]),
  activity: z.enum(Object.keys(ANNOUNCEMENT_ACTIVITY) as [AnnouncementActivity, ...AnnouncementActivity[]]),
  rubros: z
    .array(z.string().refine((r) => (CAMPAIGN_RUBROS as readonly string[]).includes(r)))
    .max(60)
    .default([]),
})

const announcementSchema = segmentSchema.extend({
  title: z.string().trim().min(3, "Escribe un título").max(80, "Máximo 80 caracteres"),
  body: z.string().trim().min(5, "Escribe el mensaje").max(400, "Máximo 400 caracteres"),
  // Solo lleva a pantallas de la app: nunca a otro sitio.
  url: z
    .string()
    .trim()
    .regex(/^\/dashboard([/?#][\w\-/?=&#]*)?$/, "Debe empezar con /dashboard")
    .or(z.literal(""))
    .optional(),
  push: z.boolean().default(false),
})
export type AnnouncementInput = z.input<typeof announcementSchema>

/** Cuántas personas recibirían el aviso. */
export async function previewAnnouncement(input: z.input<typeof segmentSchema>): Promise<ActionResult<{ count: number }>> {
  await requireAdmin()
  const parsed = segmentSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    return { ok: true, data: { count: (await segmentPeople(parsed.data)).length } }
  } catch (error) {
    return toActionError(error)
  }
}

export async function sendAnnouncement(input: AnnouncementInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = announcementSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { title, body, push, plan, activity, rubros } = parsed.data
  const url = parsed.data.url || null
  try {
    const people = await segmentPeople({ plan, activity, rubros })
    if (!people.length) return { ok: false, message: "No hay nadie en ese grupo." }
    const a = await db.announcement.create({ data: { title, body, url, push, plan, activity, rubros, recipients: people.length, createdBy: admin.email } })
    await db.notification.createMany({ data: people.map((p) => ({ businessId: p.businessId, userId: p.userId, type: "SYSTEM" as const, title, body, url, announcementId: a.id })) })
    if (push) await sendPush(people.map((p) => p.userId), { title, body, url: url ?? "/dashboard", tag: `aviso-${a.id}` })
    revalidatePath("/admin", "layout")
    const who = `${people.length} ${people.length === 1 ? "persona" : "personas"}`
    return audited("Envió un aviso", { ok: true, message: `Aviso enviado a ${who}` }, `“${title}” a ${who}`)
  } catch (error) {
    return toActionError(error)
  }
}

/** Borra el aviso: desaparece de las pantallas donde todavía se veía. */
export async function removeAnnouncement(id: string): Promise<ActionResult> {
  await requireAdmin()
  const parsed = idSchema.safeParse(id)
  if (!parsed.success) return { ok: false, message: "Aviso no encontrado." }
  try {
    const a = await db.announcement.delete({ where: { id: parsed.data }, select: { title: true } })
    revalidatePath("/admin", "layout")
    return audited("Retiró un aviso", { ok: true, message: "Aviso retirado" }, `“${a.title}”`)
  } catch (error) {
    return toActionError(error)
  }
}

/** La persona cierra un aviso suyo (nunca el de otra). */
export async function dismissNotice(id: string): Promise<ActionResult> {
  const user = await requireUser()
  const parsed = idSchema.safeParse(id)
  if (!parsed.success) return { ok: false, message: "Aviso no encontrado." }
  try {
    await db.notification.updateMany({ where: { id: parsed.data, userId: user.id, readAt: null }, data: { readAt: new Date() } })
    return { ok: true }
  } catch (error) {
    return toActionError(error)
  }
}
