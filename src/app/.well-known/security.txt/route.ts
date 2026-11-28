import { getAppUrl } from "@/lib/app-url"

// Contacto para reportar fallas de seguridad (RFC 9116). "Expires" se renueva solo: siempre un año adelante.
export const revalidate = 86400

export function GET() {
  const expires = new Date(Date.now() + 365 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, ".000Z")
  const body = [
    "Contact: mailto:contacto@ordensimple.cl",
    `Expires: ${expires}`,
    "Preferred-Languages: es, en",
    `Canonical: ${getAppUrl()}/.well-known/security.txt`,
    `Policy: ${getAppUrl()}/terminos`,
    "",
  ].join("\n")
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
