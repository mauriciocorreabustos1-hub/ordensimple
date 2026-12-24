import { db } from "@/lib/db"
import { can } from "@/lib/roles"
import { FILE_KEY, fiscalOpen } from "@/server/fiscal"
import { openBytes } from "@/server/secret-box"
import { requireBusiness } from "@/server/session"

/** El archivo original de un documento, solo para quien maneja las compras de este negocio. */
export async function GET(_request: Request, { params }: RouteContext<"/dashboard/fiscal/[id]/archivo">) {
  const ctx = await requireBusiness()
  if (!can(ctx.role, "suppliers:manage") || !fiscalOpen(ctx)) return new Response("No tienes permiso para ver este archivo.", { status: 403 })
  const { id } = await params
  const doc = await db.taxDocument.findFirst({ where: { id, businessId: ctx.businessId }, select: { file: true } })
  if (!doc?.file) return new Response("Archivo no encontrado.", { status: 404 })
  const { file } = doc
  return new Response(openBytes(file.data, FILE_KEY), {
    headers: {
      "Content-Type": file.type,
      // Siempre se descarga: nada que haya subido alguien se ejecuta dentro del sitio.
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
