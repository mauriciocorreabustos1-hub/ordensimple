"use server"

import { idSchema } from "@/lib/validations"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { sendEmail } from "@/lib/email"
import { directEmail, planGiftEmail, promoEmail } from "@/lib/email-templates"
import { maskEmail } from "@/lib/mask"
import { unsubscribeUrl } from "@/lib/unsubscribe"
import { PLANS } from "@/lib/plans"
import { isAdmin, isAdminEmail, requireAdmin, requireOwnerAdmin } from "@/server/admin"
import { audited } from "@/server/audit"
import { sendCampaignEmails } from "@/server/campaign-mail"
import { cancelSubscriptionsOf, syncSubscription } from "@/server/billing"
import { audienceWhere, CAMPAIGN_RUBROS, countAudience } from "@/server/queries/campaigns"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"

/** Borra el registro de errores (después de revisarlos). Solo administradores. */
export async function clearErrorLog(): Promise<ActionResult> {
  await requireAdmin()
  const { count } = await db.errorLog.deleteMany({})
  revalidatePath("/admin", "layout")
  return audited("Limpió los errores", { ok: true, message: count ? `Se limpiaron ${count} errores` : "No había errores" })
}

// ─── Suscripciones ──────────────────────────────────────────────────────────

const planSchema = z.enum(["FREE", "PRO", "BUSINESS"])

const setPlanSchema = z.object({
  businessId: z.string().min(1),
  plan: planSchema,
  /** Días de duración; null = sin vencimiento. Se ignora para el plan Gratis. */
  days: z.number().int().min(1).max(3650).nullable(),
  notify: z.boolean().default(false),
})

/** Cambia el plan de un negocio (regalar Pro, extender, quitar). */
export async function setBusinessPlan(input: z.input<typeof setPlanSchema>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = setPlanSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { businessId, plan, days, notify } = parsed.data

  try {
    const planExpiresAt = plan === "FREE" || days === null ? null : new Date(Date.now() + days * 86_400_000)
    const business = await db.business.update({
      where: { id: businessId },
      // Un cambio a mano reemplaza al Pro permanente de un código (si lo tenía).
      data: { plan, planExpiresAt, licenseCodeId: null },
      select: {
        name: true,
        members: { where: { role: "OWNER" }, select: { user: { select: { name: true, email: true } } }, take: 1 },
      },
    })

    const owner = business.members[0]?.user
    if (notify && owner && plan !== "FREE") {
      const email = planGiftEmail({ name: owner.name, planName: PLANS[plan].name, businessName: business.name, expiresAt: planExpiresAt })
      await sendEmail({ to: owner.email, ...email }).catch((e) => console.error("[admin] correo de plan", e))
    }

    revalidatePath("/admin", "layout")
    return audited("Cambió un plan", {
      ok: true,
      message:
        plan === "FREE"
          ? `${business.name} quedó en el plan Gratis`
          : `${business.name} ahora tiene ${PLANS[plan].name}${days ? ` por ${days} días` : " sin vencimiento"}`,
    })
  } catch (error) {
    return toActionError(error)
  }
}

/** Trae el estado real de una suscripción desde Mercado Pago (por si un aviso suyo se perdió). No cobra ni cancela nada. */
export async function refreshSubscription(id: string): Promise<ActionResult> {
  await requireAdmin()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Suscripción no encontrada." }
  try {
    const sub = await db.subscription.findUnique({ where: { id }, select: { externalId: true, status: true, business: { select: { name: true } } } })
    if (!sub) return { ok: false, message: "Suscripción no encontrada." }
    const fresh = await syncSubscription(sub.externalId)
    if (!fresh) return { ok: false, message: "Esa suscripción no corresponde a este negocio en Mercado Pago." }
    revalidatePath("/admin", "layout")
    return audited("Actualizó una suscripción", { ok: true, message: fresh.status === sub.status ? "Está al día con Mercado Pago" : "Suscripción actualizada" }, sub.business.name)
  } catch (error) {
    console.error("[admin] no se pudo consultar la suscripción", error)
    return { ok: false, message: "Mercado Pago no respondió. Intenta en unos minutos." }
  }
}

// ─── Códigos de descuento ───────────────────────────────────────────────────

const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,30}$/, "Usa de 3 a 30 letras, números o guiones (sin espacios ni tildes)"),
    kind: z.enum(["FREE_DAYS", "PERCENT"]),
    plan: z.enum(["PRO", "BUSINESS"]),
    days: z.number().int().min(1, "Mínimo 1 día").max(3650).nullable(),
    percentOff: z.number().int().min(1, "Mínimo 1%").max(100, "Máximo 100%").nullable(),
    firstMonthOnly: z.boolean().optional(),
    maxRedemptions: z.number().int().min(1, "Mínimo 1 uso").max(1_000_000).nullable(),
    expiresAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((d) => d.kind !== "FREE_DAYS" || d.days, { path: ["days"], message: "¿Cuántos días regala?" })
  .refine((d) => d.kind !== "PERCENT" || d.percentOff, { path: ["percentOff"], message: "¿Qué porcentaje de descuento?" })

export type CouponInput = z.input<typeof couponSchema>

export async function createCoupon(input: CouponInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = couponSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data

  try {
    await db.coupon.create({
      data: {
        code: d.code,
        kind: d.kind,
        plan: d.plan,
        days: d.kind === "FREE_DAYS" ? d.days : null,
        percentOff: d.kind === "PERCENT" ? d.percentOff : null,
        firstMonthOnly: d.kind === "PERCENT" && Boolean(d.firstMonthOnly),
        maxRedemptions: d.maxRedemptions,
        // Vence al terminar el día indicado (hora de Chile).
        expiresAt: d.expiresAt ? new Date(`${d.expiresAt}T23:59:59-03:00`) : null,
        note: d.note || null,
        createdBy: admin.email,
      },
    })
    revalidatePath("/admin", "layout")
    return audited("Creó un código", { ok: true, message: `Código ${d.code} creado` })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Ya existe un código con ese nombre.", fieldErrors: { code: ["Ya existe"] } }
    }
    return toActionError(error)
  }
}

export async function toggleCoupon(id: string, active: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Código no encontrado." }
  await requireAdmin()
  try {
    const coupon = await db.coupon.update({ where: { id }, data: { active }, select: { code: true } })
    revalidatePath("/admin", "layout")
    return audited("Cambió un código", { ok: true, message: active ? "Código activado" : "Código pausado" }, `${coupon.code}: ${active ? "activado" : "pausado"}`)
  } catch (error) {
    return toActionError(error)
  }
}

export async function deleteCoupon(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Código no encontrado." }
  await requireAdmin()
  try {
    // Borrar el código no quita lo que ya ganaron quienes lo usaron.
    const coupon = await db.coupon.delete({ where: { id }, select: { code: true } })
    revalidatePath("/admin", "layout")
    return audited("Eliminó un código", { ok: true, message: "Código eliminado" }, coupon.code)
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Correos de promoción ───────────────────────────────────────────────────

const campaignSchema = z.object({
  subject: z.string().trim().min(3, "Escribe el asunto").max(150),
  body: z.string().trim().min(10, "Escribe el mensaje").max(5000),
  buttonLabel: z.string().trim().max(40).optional(),
  buttonUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https?:\/\/\S+$/.test(v), "El enlace debe empezar con https://")
    .optional(),
  couponCode: z.string().trim().toUpperCase().max(30).optional(),
  audience: z.enum(["ALL", "FREE", "PAID"]),
  /** Rubros a los que se envía (vacío: todos). */
  rubros: z
    .array(z.string().refine((r) => (CAMPAIGN_RUBROS as readonly string[]).includes(r), "Rubro desconocido"))
    .max(20)
    .optional(),
})

export type CampaignInput = z.input<typeof campaignSchema>

async function parseCampaign(input: CampaignInput) {
  const parsed = campaignSchema.safeParse(input)
  if (!parsed.success) return { error: validationError(parsed.error) }
  const d = parsed.data
  if (Boolean(d.buttonLabel) !== Boolean(d.buttonUrl)) {
    return { error: { ok: false as const, message: "Para el botón, escribe el texto y el enlace (o deja ambos vacíos)." } }
  }
  if (d.couponCode) {
    const coupon = await db.coupon.findUnique({ where: { code: d.couponCode }, select: { active: true } })
    if (!coupon || !coupon.active) {
      return { error: { ok: false as const, message: `El código ${d.couponCode} no existe o está pausado.` } }
    }
  }
  return { data: d }
}

function buildPromo(d: z.output<typeof campaignSchema>, user: { id: string; name: string; email: string }) {
  const unsub = unsubscribeUrl(user.id)
  const email = promoEmail({ ...d, name: user.name, unsubscribeUrl: unsub })
  return {
    to: user.email,
    ...email,
    headers: {
      "List-Unsubscribe": `<${unsub.replace("/baja?", "/api/baja?")}>, <mailto:contacto@ordensimple.cl?subject=baja>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  }
}

/** Envía el correo solo al administrador, para revisarlo antes del envío masivo. */
export async function sendTestCampaign(input: CampaignInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const r = await parseCampaign(input)
  if (r.error) return r.error
  try {
    const email = buildPromo(r.data, { id: admin.id, name: admin.name, email: admin.email })
    await sendEmail({ ...email, subject: `[Prueba] ${email.subject}` })
    return { ok: true, message: `Te enviamos una prueba a ${admin.email}` }
  } catch (error) {
    return toActionError(error)
  }
}

/** Envío masivo: solo a quienes aceptaron recibir ofertas, con enlace para darse de baja. */
export async function sendCampaign(input: CampaignInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const r = await parseCampaign(input)
  if (r.error) return r.error
  const d = r.data

  try {
    const users = await db.user.findMany({
      where: await audienceWhere(d.audience, d.rubros ?? []),
      select: { id: true, name: true, email: true },
    })
    if (users.length === 0) return { ok: false, message: "No hay personas que hayan aceptado recibir ofertas en ese grupo y esos rubros." }

    const campaign = await db.emailCampaign.create({
      data: {
        subject: d.subject,
        body: d.body,
        buttonLabel: d.buttonLabel || null,
        buttonUrl: d.buttonUrl || null,
        couponCode: d.couponCode || null,
        audience: d.audience,
        rubros: d.rubros ?? [],
        recipients: users.length,
        createdBy: admin.email,
      },
    })

    const { sent, failed } = await sendCampaignEmails(campaign.id, users.map((u) => ({ userId: u.id, url: d.buttonUrl || null, build: (url) => buildPromo({ ...d, buttonUrl: url ?? undefined }, u) })))

    revalidatePath("/admin", "layout")
    if (sent === 0) return { ok: false, message: "No se pudo enviar ningún correo. Revisa la configuración de Resend." }
    return audited("Envió una promoción", {
      ok: true,
      message: failed ? `Se enviaron ${sent} correos; ${failed} fallaron` : `¡Listo! Se enviaron ${sent} correo${sent === 1 ? "" : "s"}`,
    })
  } catch (error) {
    return toActionError(error)
  }
}

/** Cuántas personas recibirían el envío con ese plan y esos rubros (para mostrarlo antes de enviar). */
export async function previewCampaignAudience(input: Pick<CampaignInput, "audience" | "rubros">): Promise<ActionResult<{ count: number }>> {
  await requireAdmin()
  const parsed = campaignSchema.pick({ audience: true, rubros: true }).safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    return { ok: true, data: { count: await countAudience(parsed.data.audience, parsed.data.rubros ?? []) } }
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Cupos extra ────────────────────────────────────────────────────────────

const extrasSchema = z.object({
  businessId: z.string().min(1),
  extraProducts: z.number().int().min(0).max(100_000),
  extraMembers: z.number().int().min(0).max(1_000),
})

/** Regala productos o trabajadores extra a un negocio, por sobre lo que da su plan. */
export async function setBusinessExtras(input: z.input<typeof extrasSchema>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = extrasSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Usa números enteros (0 o más)." }
  const { businessId, extraProducts, extraMembers } = parsed.data
  try {
    const b = await db.business.update({ where: { id: businessId }, data: { extraProducts, extraMembers }, select: { name: true } })
    revalidatePath("/admin", "layout")
    const parts = [
      extraProducts ? `+${extraProducts} productos` : null,
      extraMembers ? `+${extraMembers} trabajador${extraMembers === 1 ? "" : "es"}` : null,
    ].filter(Boolean)
    return audited("Cambió los cupos", { ok: true, message: parts.length ? `${b.name}: ${parts.join(" y ")}` : `${b.name} quedó sin cupos extra` })
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Correo a personas específicas ──────────────────────────────────────────

/** Busca personas por nombre o correo para elegir a quién escribirle. */
export async function searchUsersForEmail(q: string) {
  await requireAdmin()
  const term = String(q ?? "")
    .trim()
    .slice(0, 80)
  if (term.length < 2) return []
  const rows = await db.user.findMany({
    where: { OR: [{ name: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] },
    select: { id: true, name: true, email: true, marketingOptIn: true },
    orderBy: { createdAt: "desc" },
    take: 8,
  })
  return rows.map((u) => ({ ...u, email: maskEmail(u.email) }))
}

const directSchema = z.object({
  userIds: z.array(z.string().min(1)).max(50, "Máximo 50 personas por envío"),
  subject: z.string().trim().min(3, "Escribe el asunto").max(150),
  body: z.string().trim().min(10, "Escribe el mensaje").max(5000),
  buttonLabel: z.string().trim().max(40).optional(),
  buttonUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https?:\/\/\S+$/.test(v), "El enlace debe empezar con https://")
    .optional(),
  /** Si es promoción, solo llega a quien aceptó recibir ofertas y trae el enlace para darse de baja. */
  promo: z.boolean(),
})

export type DirectEmailInput = z.input<typeof directSchema>

function parseDirect(input: DirectEmailInput) {
  const parsed = directSchema.safeParse(input)
  if (!parsed.success) return { error: validationError(parsed.error) }
  const d = parsed.data
  if (Boolean(d.buttonLabel) !== Boolean(d.buttonUrl)) {
    return { error: { ok: false as const, message: "Para el botón, escribe el texto y el enlace (o deja ambos vacíos)." } }
  }
  return { data: d }
}

function buildDirect(d: z.output<typeof directSchema>, user: { id: string; name: string; email: string }) {
  if (d.promo) return buildPromo({ ...d, couponCode: undefined, audience: "ALL" }, user)
  return { to: user.email, ...directEmail({ ...d, name: user.name }) }
}

/** Envía el correo solo al administrador, para revisarlo antes. */
export async function sendTestDirectEmail(input: DirectEmailInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const r = parseDirect(input)
  if (r.error) return r.error
  try {
    const email = buildDirect(r.data, { id: admin.id, name: admin.name, email: admin.email })
    await sendEmail({ ...email, subject: `[Prueba] ${email.subject}` })
    return { ok: true, message: `Te enviamos una prueba a ${admin.email}` }
  } catch (error) {
    return toActionError(error)
  }
}

/** Envía un correo a las personas elegidas (máximo 50) y lo deja en el historial. */
export async function sendDirectEmail(input: DirectEmailInput): Promise<ActionResult> {
  const admin = await requireAdmin()
  const r = parseDirect(input)
  if (r.error) return r.error
  const d = r.data
  if (d.userIds.length === 0) return { ok: false, message: "Elige al menos una persona." }

  try {
    const found = await db.user.findMany({
      where: { id: { in: d.userIds } },
      select: { id: true, name: true, email: true, marketingOptIn: true },
    })
    // Una promoción no le llega a quien no quiere recibir ofertas.
    const users = d.promo ? found.filter((u) => u.marketingOptIn) : found
    const skipped = found.length - users.length
    if (users.length === 0) {
      return {
        ok: false,
        message: d.promo
          ? "Ninguna de esas personas aceptó recibir ofertas. Si es un aviso o una respuesta, desmarca “Es una promoción”."
          : "No encontramos a esas personas.",
      }
    }

    const campaign = await db.emailCampaign.create({
      data: {
        subject: d.subject,
        body: d.body,
        buttonLabel: d.buttonLabel || null,
        buttonUrl: d.buttonUrl || null,
        audience: "DIRECT",
        recipients: users.length,
        toEmails: users.map((u) => u.email).join(", "),
        createdBy: admin.email,
      },
    })
    const { sent, failed } = await sendCampaignEmails(campaign.id, users.map((u) => ({ userId: u.id, url: d.buttonUrl || null, build: (url) => buildDirect({ ...d, buttonUrl: url ?? undefined }, u) })))

    revalidatePath("/admin", "layout")
    if (sent === 0) return { ok: false, message: "No se pudo enviar el correo. Revisa la configuración de Resend." }
    const parts = [`¡Listo! Se envi${sent === 1 ? "ó 1 correo" : `aron ${sent} correos`}`]
    if (failed) parts.push(`${failed} fallaron`)
    if (skipped) parts.push(`${skipped} no aceptan ofertas y se omitieron`)
    return audited("Escribió a personas", { ok: true, message: parts.join(" · ") })
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Eliminar cuentas ───────────────────────────────────────────────────────

const deleteUserSchema = z.object({
  userId: z.string().min(1),
  /** Se escribe el correo para confirmar: evita borrar a la persona equivocada. */
  confirmEmail: z.string().trim().toLowerCase(),
})

/**
 * Elimina una cuenta para siempre: el usuario y los negocios donde es dueño (con todas sus ventas,
 * gastos, productos y clientes). De los negocios de otros solo se quita su acceso.
 */
export async function deleteUserAccount(input: z.input<typeof deleteUserSchema>): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = deleteUserSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Datos inválidos." }
  const { userId, confirmEmail } = parsed.data

  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { email: true, memberships: { where: { role: "OWNER" }, select: { businessId: true } } },
    })
    if (!user) return { ok: false, message: "Esa cuenta ya no existe." }
    if (user.email.toLowerCase() !== confirmEmail) return { ok: false, message: "El correo no coincide. No se eliminó nada." }
    if (user.email.toLowerCase() === admin.email.toLowerCase())
      return { ok: false, message: "No puedes eliminar tu propia cuenta desde aquí." }
    if (await isAdmin(user.email)) return { ok: false, message: "No se puede eliminar la cuenta de un administrador." }

    const ownedIds = user.memberships.map((m) => m.businessId)
    // Si pagaba, se cancela en Mercado Pago antes de borrar (si no, le seguirían cobrando sin cuenta).
    if (!(await cancelSubscriptionsOf(ownedIds))) {
      return { ok: false, message: "No se pudo cancelar su suscripción en Mercado Pago. No se eliminó nada; intenta de nuevo." }
    }
    await db.$transaction([
      // Borra en cascada ventas, gastos, productos, clientes, invitaciones, etc. de sus negocios.
      db.business.deleteMany({ where: { id: { in: ownedIds } } }),
      // Borra en cascada sesiones, accesos a otros negocios y notificaciones.
      db.user.delete({ where: { id: userId } }),
    ])
    // Quien tenía abierto un negocio borrado entrará al siguiente que tenga.
    if (ownedIds.length) await db.user.updateMany({ where: { activeBusinessId: { in: ownedIds } }, data: { activeBusinessId: null } })

    console.info(`[admin] ${admin.email} eliminó la cuenta ${user.email} y ${ownedIds.length} negocio(s)`)
    revalidatePath("/admin", "layout")
    return audited("Eliminó una cuenta", { ok: true, message: `Se eliminó la cuenta ${user.email}` })
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Notas internas sobre un usuario ────────────────────────────────────────

const noteSchema = z.object({ userId: z.string().min(1).max(60), text: z.string().trim().min(2, "Escribe la nota").max(1000) })

export async function addAdminNote(input: z.input<typeof noteSchema>): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = noteSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    await db.adminNote.create({ data: { userId: parsed.data.userId, text: parsed.data.text, author: admin.email } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath(`/admin/usuarios/${parsed.data.userId}`)
  revalidatePath("/admin", "layout")
  return audited("Escribió una nota", { ok: true, message: "Nota guardada" })
}

export async function deleteAdminNote(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Nota no encontrada." }
  await requireAdmin()
  try {
    const note = await db.adminNote.delete({ where: { id: z.string().min(1).max(60).parse(id) }, select: { userId: true } })
    revalidatePath(`/admin/usuarios/${note.userId}`)
    revalidatePath("/admin", "layout")
  } catch (error) {
    return toActionError(error)
  }
  return audited("Borró una nota", { ok: true, message: "Nota borrada" })
}

/** Manda el enlace para confirmar el correo a quienes aún no lo confirman (máximo 80 por vez). */
export async function sendVerifyLinks(): Promise<ActionResult> {
  await requireAdmin()
  try {
    const { sendVerifyLinksToUnverified } = await import("@/server/verify-reminders")
    const r = await sendVerifyLinksToUnverified(80)
    revalidatePath("/admin", "layout")
    return audited("Envió enlaces para confirmar", {
      ok: true,
      message: r.remaining
        ? `Enviados ${r.sent}. Quedan ${r.remaining}: vuelve a tocar el botón mañana.`
        : `Enviados ${r.sent}. Listo, ya se les mandó a todos.`,
    })
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Invita a un amigo ──────────────────────────────────────────────────────

const referralProgramSchema = z.object({
  enabled: z.boolean(),
  plan: z.enum(["PRO", "BUSINESS"]),
  invitedDays: z.number().int().min(0).max(365),
  referrerDays: z.number().int().min(0).max(365),
  referrerTrigger: z.enum(["REGISTRO", "VENTAS", "PAGO"]),
  minSales: z.number().int().min(1).max(500),
  maxRewards: z.number().int().min(1).max(1000).nullable(),
})
export type ReferralProgramInput = z.input<typeof referralProgramSchema>

/** Guarda las reglas de "Invita a un amigo". Valen para las invitaciones nuevas y las pendientes. */
export async function saveReferralProgram(input: ReferralProgramInput): Promise<ActionResult> {
  await requireAdmin()
  const parsed = referralProgramSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  try {
    await db.referralProgram.upsert({ where: { id: "default" }, create: { id: "default", ...parsed.data }, update: parsed.data })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  revalidatePath("/dashboard/invitar")
  return audited("Cambió las invitaciones", { ok: true, message: parsed.data.enabled ? "Reglas guardadas" : "Programa pausado" })
}

// ─── Enlaces especiales (campañas) ──────────────────────────────────────────

const specialLinkSchema = z.object({
  name: z.string().trim().min(2, "Ponle un nombre, ej.: Instagram octubre").max(60),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,32}$/, "Usa de 3 a 32 letras minúsculas, números o guiones (sin espacios ni tildes)"),
  plan: z.enum(["PRO", "BUSINESS"]),
  days: z.number().int().min(1, "Mínimo 1 día").max(365, "Máximo 365 días"),
  maxUses: z.number().int().min(1, "Mínimo 1").max(1_000_000).nullable(),
  expiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
})
export type SpecialLinkInput = z.input<typeof specialLinkSchema>

export async function createSpecialLink(input: SpecialLinkInput): Promise<ActionResult> {
  await requireAdmin()
  const parsed = specialLinkSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  // El enlace comparte dirección con los de los clientes (ordensimple.cl/amigo/...): no puede repetir uno de ellos.
  if (await db.business.findUnique({ where: { referralCode: d.code }, select: { id: true } })) {
    return { ok: false, message: "Ese enlace ya lo usa un cliente. Elige otro.", fieldErrors: { code: ["Ya existe"] } }
  }
  try {
    await db.specialLink.create({
      data: { ...d, expiresAt: d.expiresAt ? new Date(`${d.expiresAt}T23:59:59-03:00`) : null },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Ya tienes un enlace con ese nombre. Elige otro.", fieldErrors: { code: ["Ya existe"] } }
    }
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  return audited("Creó un enlace", { ok: true, message: "Enlace creado" }, `${d.name} (${d.code})`)
}

export async function toggleSpecialLink(id: string, active: boolean): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Enlace no encontrado." }
  await requireAdmin()
  const link = await db.specialLink.update({ where: { id }, data: { active }, select: { name: true } })
  revalidatePath("/admin", "layout")
  return audited("Cambió un enlace", { ok: true, message: active ? "Enlace activado" : "Enlace pausado" }, `${link.name}: ${active ? "activado" : "pausado"}`)
}

export async function deleteSpecialLink(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Enlace no encontrado." }
  await requireAdmin()
  const link = await db.specialLink.delete({ where: { id }, select: { name: true } })
  revalidatePath("/admin", "layout")
  return audited("Eliminó un enlace", { ok: true, message: "Enlace eliminado" }, link.name)
}

// ─── Administradores ────────────────────────────────────────────────────────

const adminEmailSchema = z.email("Escribe un correo válido.").trim().toLowerCase().max(200)

/** Agrega un administrador por correo (puede crear su cuenta después). Solo los dueños. */
export async function addAdmin(email: string): Promise<ActionResult> {
  const owner = await requireOwnerAdmin()
  const parsed = adminEmailSchema.safeParse(email)
  if (!parsed.success) return { ok: false, message: "Escribe un correo válido." }
  if (isAdminEmail(parsed.data)) return { ok: false, message: "Ese correo ya es dueño del panel." }
  try {
    await db.adminUser.create({ data: { email: parsed.data, addedBy: owner.email } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: false, message: "Ese correo ya es administrador." }
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  return audited("Agregó un administrador", { ok: true, message: `${parsed.data} ahora es administrador` })
}

/** Quita un administrador agregado desde el panel (los dueños de Vercel no se pueden quitar aquí). */
export async function removeAdmin(email: string): Promise<ActionResult> {
  await requireOwnerAdmin()
  const parsed = adminEmailSchema.safeParse(email)
  if (!parsed.success) return { ok: false, message: "Correo no válido." }
  if (isAdminEmail(parsed.data)) return { ok: false, message: "Los dueños no se pueden quitar desde aquí." }
  await db.adminUser.deleteMany({ where: { email: parsed.data } })
  revalidatePath("/admin", "layout")
  return audited("Quitó un administrador", { ok: true, message: `${parsed.data} ya no es administrador` })
}
