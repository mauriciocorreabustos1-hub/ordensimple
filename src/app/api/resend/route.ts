import { verifySvix } from "@/lib/svix"
import { applyDeliveryEvent } from "@/server/campaign-mail"

// Avisos de Resend: correo entregado, rebotado o marcado como spam. Se configura en Resend, sección Webhooks, con la
// dirección https://www.ordensimple.cl/api/resend y la clave en RESEND_WEBHOOK_SECRET.
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!secret) return new Response(null, { status: 404 })
  const body = await request.text()
  const h = request.headers
  if (!verifySvix(secret, { id: h.get("svix-id"), timestamp: h.get("svix-timestamp"), signature: h.get("svix-signature") }, body)) return new Response(null, { status: 401 })
  let event: { type?: unknown; created_at?: unknown; data?: { email_id?: unknown } }
  try {
    event = JSON.parse(body)
  } catch {
    return new Response(null, { status: 400 })
  }
  const messageId = event?.data?.email_id
  if (typeof event?.type !== "string" || typeof messageId !== "string") return new Response(null, { status: 200 })
  const at = new Date(typeof event.created_at === "string" ? event.created_at : Date.now())
  await applyDeliveryEvent(event.type, messageId, Number.isNaN(at.getTime()) ? new Date() : at)
  return new Response(null, { status: 200 })
}
