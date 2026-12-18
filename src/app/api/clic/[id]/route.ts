import { getAppUrl } from "@/lib/app-url"
import { registerClick } from "@/server/campaign-mail"

// Botón de un correo: cuenta el clic y lleva a su destino, que está guardado en la base (no viene en el enlace).
export async function GET(request: Request, { params }: RouteContext<"/api/clic/[id]">) {
  const { id } = await params
  let url: string | null = null
  try {
    // HEAD lo mandan los programas que revisan enlaces, no una persona.
    if (request.method === "GET" && /^[0-9a-f-]{36}$/.test(id)) url = await registerClick(id)
  } catch (error) {
    console.error("[campañas] clic no anotado", error)
  }
  return new Response(null, { status: 302, headers: { Location: url ?? getAppUrl(), "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } })
}
