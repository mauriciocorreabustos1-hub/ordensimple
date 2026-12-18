import "server-only"
import { randomUUID } from "node:crypto"
import { db } from "@/lib/db"
import { getAppUrl } from "@/lib/app-url"
import { sendEmailBatch } from "@/lib/email"

type Email = Parameters<typeof sendEmailBatch>[0][number]

/**
 * Envía una campaña y deja una fila por persona, para saber después si se entregó, si tocó el botón y si hizo lo que se le
 * pedía. El botón lleva un enlace propio que cuenta el clic y redirige a la dirección guardada aquí (nunca a una que venga
 * en el enlace).
 */
export async function sendCampaignEmails(campaignId: string, items: { userId: string; url: string | null; build: (url: string | null) => Email }[]) {
  const rows = items.map((i) => ({ ...i, id: randomUUID() }))
  await db.emailSend.createMany({ data: rows.map((r) => ({ id: r.id, campaignId, userId: r.userId, url: r.url })) })
  const { sent, failed, ids } = await sendEmailBatch(rows.map((r) => r.build(r.url ? `${getAppUrl()}/api/clic/${r.id}` : null)))
  try {
    const lost = rows.filter((_, i) => ids[i] === false).map((r) => r.id)
    const known = rows.flatMap((r, i) => (typeof ids[i] === "string" ? [{ id: r.id, message: ids[i] as string }] : []))
    if (lost.length) await db.emailSend.updateMany({ where: { id: { in: lost } }, data: { failed: true } })
    if (known.length)
      await db.$executeRaw`UPDATE "email_send" e SET "messageId" = v.message FROM UNNEST(${known.map((k) => k.id)}::text[], ${known.map((k) => k.message)}::text[]) AS v(id, message) WHERE e."id" = v.id`
  } catch (error) {
    // Los correos ya salieron: perder el seguimiento no puede parecer un envío fallido (alguien lo repetiría).
    console.error("[campañas] no se pudo anotar el seguimiento", error)
  }
  await db.emailCampaign.update({ where: { id: campaignId }, data: { sentCount: sent, failedCount: failed, sentAt: new Date() } })
  return { sent, failed }
}

/** Cuenta el clic y devuelve adónde va el botón. */
export async function registerClick(id: string, now = new Date()) {
  const send = await db.emailSend.findUnique({ where: { id }, select: { url: true, clickedAt: true } })
  if (!send?.url) return null
  await db.emailSend.update({ where: { id }, data: { clicks: { increment: 1 }, ...(send.clickedAt ? {} : { clickedAt: now }) } })
  return send.url
}

/** Aviso de Resend sobre un correo. Quien lo marca como spam deja de recibir ofertas y consejos. */
export async function applyDeliveryEvent(type: string, messageId: string, at: Date) {
  const where = { messageId }
  if (type === "email.delivered") return (await db.emailSend.updateMany({ where: { ...where, deliveredAt: null }, data: { deliveredAt: at } })).count
  if (type === "email.bounced") return (await db.emailSend.updateMany({ where: { ...where, bouncedAt: null }, data: { bouncedAt: at } })).count
  if (type !== "email.complained") return 0
  const send = await db.emailSend.findUnique({ where, select: { id: true, userId: true } })
  if (!send) return 0
  await db.emailSend.update({ where: { id: send.id }, data: { complainedAt: at } })
  if (send.userId) await db.user.updateMany({ where: { id: send.userId }, data: { marketingOptIn: false, nudgeStep: 99 } })
  return 1
}
