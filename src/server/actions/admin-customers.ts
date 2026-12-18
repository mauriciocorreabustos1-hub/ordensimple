"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { REMINDER_SEGMENT_KEYS } from "@/server/queries/sales-reminders"
import { idSchema } from "@/lib/validations"
import { requireAdmin } from "@/server/admin"
import { audited } from "@/server/audit"
import { allowAttempt } from "@/server/rate-limit"
import { planReactivation } from "@/server/reactivation"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

const revealSchema = z.object({ kind: z.enum(["correo", "pagador", "codigo"]), id: idSchema })
export type RevealInput = z.input<typeof revealSchema>

/** Muestra un dato tapado del panel (un correo o un código de activación) y deja anotado quién lo vio. */
export async function revealSensitive(input: RevealInput): Promise<ActionResult<{ value: string }>> {
  const admin = await requireAdmin()
  const parsed = revealSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "No encontramos ese dato." }
  const { kind, id } = parsed.data
  try {
    // Ver datos de a uno es normal; sacar cientos seguidos, no.
    if (!(await allowAttempt(`ver-datos:${admin.id}`, 100, 60 * 60_000))) return { ok: false, message: "Viste muchos datos en poco tiempo. Espera una hora." }
    if (kind === "codigo") {
      const code = await db.activationCode.findUnique({ where: { id }, select: { code: true } })
      if (!code) return { ok: false, message: "Ese código ya no existe." }
      return audited("Vio un código Pro permanente", { ok: true, data: { value: code.code } }, `Código terminado en ${code.code.slice(-4)}`)
    }
    if (kind === "pagador") {
      const sub = await db.subscription.findUnique({ where: { id }, select: { payerEmail: true, business: { select: { name: true } } } })
      if (!sub) return { ok: false, message: "Esa suscripción ya no existe." }
      return audited("Vio el correo de quien paga", { ok: true, data: { value: sub.payerEmail } }, sub.business.name)
    }
    const user = await db.user.findUnique({ where: { id }, select: { name: true, email: true } })
    if (!user) return { ok: false, message: "Esa cuenta ya no existe." }
    return audited("Vio un correo", { ok: true, data: { value: user.email } }, user.name)
  } catch (error) {
    return toActionError(error) as ActionResult<{ value: string }>
  }
}

/** Marca (o desmarca) una cuenta como de prueba: sale de las métricas y de los correos masivos. */
export async function setTestAccount(userId: string, isTest: boolean): Promise<ActionResult> {
  await requireAdmin()
  const parsed = z.object({ userId: idSchema, isTest: z.boolean() }).safeParse({ userId, isTest })
  if (!parsed.success) return { ok: false, message: "Cuenta no encontrada." }
  try {
    const user = await db.user.update({ where: { id: parsed.data.userId }, data: { isTest: parsed.data.isTest }, select: { name: true } })
    revalidatePath("/admin", "layout")
    return audited(isTest ? "Marcó una cuenta de prueba" : "Quitó la marca de prueba", { ok: true, message: isTest ? "Marcada como cuenta de prueba" : "Ahora cuenta como cliente" }, user.name)
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Reactivación automática ────────────────────────────────────────────────

const reactivationSchema = z.object({
  enabled: z.boolean(),
  segments: z.array(z.enum(REMINDER_SEGMENT_KEYS as ["configurar", "primera", "volver"])).max(3),
  gapDays: z.number().int().min(7, "Mínimo 7 días").max(90, "Máximo 90 días"),
  maxPerPerson: z.number().int().min(1, "Mínimo 1").max(6, "Máximo 6"),
  dailyLimit: z.number().int().min(1, "Mínimo 1").max(80, "Máximo 80"),
})
export type ReactivationInput = z.input<typeof reactivationSchema>

export async function saveReactivation(input: ReactivationInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = reactivationSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = { ...parsed.data, segments: [...new Set(parsed.data.segments)] }
  if (d.enabled && !d.segments.length) return { ok: false, message: "Elige al menos un grupo." }
  try {
    const data = { ...d, updatedBy: admin.email }
    await db.reactivationSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data })
    revalidatePath("/admin", "layout")
    return audited(
      "Cambió la reactivación automática",
      { ok: true, message: d.enabled ? "Reactivación automática encendida" : "Reactivación automática apagada" },
      `${d.enabled ? "Encendida" : "Apagada"}. Grupos: ${d.segments.join(", ") || "ninguno"}. Cada ${d.gapDays} días como mínimo, ${d.maxPerPerson} por persona, ${d.dailyLimit} por día`,
    )
  } catch (error) {
    return toActionError(error)
  }
}

/** A cuántas personas les llegaría hoy con esas reglas, antes de guardarlas. */
export async function previewReactivation(input: ReactivationInput): Promise<ActionResult<ReactivationPreview>> {
  await requireAdmin()
  const parsed = reactivationSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error) as ActionResult<ReactivationPreview>
  try {
    const { batches, skipped } = await planReactivation(parsed.data)
    return { ok: true, data: { groups: batches.map((b) => ({ segment: b.segment, count: b.people.length, waiting: b.waiting })), skipped } }
  } catch (error) {
    return toActionError(error) as ActionResult<ReactivationPreview>
  }
}
export type ReactivationPreview = { groups: { segment: "configurar" | "primera" | "volver"; count: number; waiting: number }[]; skipped: { consent: number; broken: number; recent: number; limit: number } }
