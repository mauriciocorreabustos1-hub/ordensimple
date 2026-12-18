import "server-only"
import { getAppUrl } from "@/lib/app-url"
import { db } from "@/lib/db"
import { reminderEmail } from "@/lib/email-templates"
import { unsubscribeUrl } from "@/lib/unsubscribe"
import { sendCampaignEmails } from "@/server/campaign-mail"
import { REMINDER_SEGMENTS, type ReminderPerson, type ReminderSegment } from "@/server/queries/sales-reminders"

export type ReminderText = { segment: ReminderSegment; subject: string; body: string; buttonLabel: string }

export const reminderUrl = (segment: ReminderSegment) => `${getAppUrl()}${segment === "configurar" ? "/onboarding" : "/dashboard?registrar=venta"}`

export function buildReminder(d: ReminderText, person: Pick<ReminderPerson, "id" | "name" | "email" | "businessName" | "days">, url = reminderUrl(d.segment)) {
  const fill = (s: string) => s.replaceAll("{negocio}", person.businessName ?? "tu negocio").replaceAll("{dias}", person.days !== null ? String(person.days) : "varios")
  const unsub = unsubscribeUrl(person.id)
  return {
    to: person.email,
    ...reminderEmail({ name: person.name, subject: fill(d.subject), body: fill(d.body), buttonLabel: fill(d.buttonLabel), buttonUrl: url, unsubscribeUrl: unsub }),
    headers: {
      "List-Unsubscribe": `<${unsub.replace("/baja?", "/api/baja?")}>, <mailto:contacto@ordensimple.cl?subject=baja>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  }
}

/** Crea la campaña en el historial y la envía. La usan el envío a mano y el automático. */
export async function sendReminderCampaign(d: ReminderText, people: ReminderPerson[], createdBy: string) {
  const url = reminderUrl(d.segment)
  const campaign = await db.emailCampaign.create({
    data: {
      subject: d.subject,
      body: d.body,
      buttonLabel: d.buttonLabel,
      buttonUrl: url,
      audience: REMINDER_SEGMENTS[d.segment].audience,
      recipients: people.length,
      toEmails: people.map((p) => p.email).join(", "),
      createdBy,
    },
  })
  return sendCampaignEmails(campaign.id, people.map((p) => ({ userId: p.id, url, build: (tracked) => buildReminder(d, p, tracked ?? url) })))
}
