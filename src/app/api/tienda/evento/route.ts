import { z } from "zod"
import { db } from "@/lib/db"
import { detectDevice, detectSource } from "@/lib/links"
import { STORE_SLUG_RE } from "@/lib/store"
import { readVisitor } from "@/server/visits"

// Visitas de la tienda online: entró, miró un producto, agregó al carro, abrió el pedido. Los pedidos y las reservas no
// pasan por aquí: se cuentan de los datos reales. Cada paso cuenta una vez por visitante cada media hora.

const schema = z.object({
  slug: z.string().max(40),
  kind: z.enum(["VIEW", "PRODUCT", "CART", "CHECKOUT"]),
  productId: z.string().max(40).optional(),
  ref: z.string().max(500).nullable().optional(),
  search: z.string().max(500).nullable().optional(),
})

const noContent = () => new Response(null, { status: 204 })

export async function POST(request: Request) {
  const raw = await request.text()
  if (raw.length > 2000) return new Response(null, { status: 413 })
  let body: z.infer<typeof schema>
  try {
    body = schema.parse(JSON.parse(raw))
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!STORE_SLUG_RE.test(body.slug)) return noContent()
  const who = await readVisitor(request, "tienda")
  if (!who) return noContent()
  const store = await db.business.findUnique({ where: { storeSlug: body.slug }, select: { id: true, storeEnabled: true } })
  if (!store?.storeEnabled) return noContent()
  let productId: string | null = null
  if (body.productId) {
    productId = (await db.product.findFirst({ where: { id: body.productId, businessId: store.id }, select: { id: true } }))?.id ?? null
    if (!productId) return noContent()
  }
  const recent = await db.storeEvent.findFirst({
    where: { businessId: store.id, visitor: who.visitor, kind: body.kind, ...(productId ? { productId } : {}), createdAt: { gte: new Date(Date.now() - 30 * 60_000) } },
    select: { id: true },
  })
  if (recent) return noContent()
  await db.storeEvent.create({
    data: {
      businessId: store.id,
      kind: body.kind,
      productId,
      visitor: who.visitor,
      source: body.kind === "VIEW" ? detectSource(body.ref, body.search) : null,
      device: detectDevice(who.ua),
    },
  })
  return noContent()
}
