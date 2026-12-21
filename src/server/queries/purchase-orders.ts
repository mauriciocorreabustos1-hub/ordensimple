import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import type { OrderView } from "@/components/contacts/purchase-orders"
import { formatDate, startOfDay, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"

const OPEN = ["DRAFT", "SENT", "PARTIAL"] as const

const select = {
  id: true,
  number: true,
  status: true,
  note: true,
  expectedAt: true,
  total: true,
  receivedAt: true,
  createdAt: true,
  supplier: { select: { name: true, phone: true } },
  items: { select: { id: true, productId: true, description: true, unit: true, quantity: true, received: true, unitCost: true }, orderBy: { id: "asc" } },
} satisfies Prisma.PurchaseOrderSelect

export type OrderRow = Prisma.PurchaseOrderGetPayload<{ select: typeof select }>

/** El pedido como lo necesita la pantalla (fechas en la zona del negocio). */
export const orderView = (o: OrderRow, timezone: string, now: Date): OrderView => ({
  id: o.id,
  number: o.number,
  status: o.status,
  supplier: o.supplier?.name ?? "",
  phone: o.supplier?.phone ?? null,
  note: o.note ?? "",
  expectedAt: o.expectedAt ? toDateKey(o.expectedAt, timezone) : "",
  expectedLabel: o.expectedAt ? formatDate(o.expectedAt, timezone, { day: "numeric", month: "long" }) : null,
  late: Boolean(o.expectedAt && o.expectedAt < startOfDay(now, timezone)),
  total: o.total,
  items: o.items.map((i) => ({ ...i, received: i.received ?? 0 })),
})

/** Pedidos que faltan por llegar (todos) y los últimos terminados. */
export async function getPurchaseOrders(businessId: string) {
  const where = { businessId }
  const [open, closed] = await Promise.all([
    db.purchaseOrder.findMany({ where: { ...where, status: { in: [...OPEN] } }, orderBy: [{ expectedAt: { sort: "asc", nulls: "last" } }, { number: "desc" }], select }),
    db.purchaseOrder.findMany({ where: { ...where, status: { notIn: [...OPEN] } }, orderBy: { number: "desc" }, take: 6, select }),
  ])
  return { open, closed }
}

/** Lo que ya se pidió y todavía no llega, por producto (los borradores no cuentan: aún no se piden). */
export async function onTheWay(businessId: string) {
  const items = await db.purchaseOrderItem.findMany({
    where: { productId: { not: null }, order: { businessId, status: { in: ["SENT", "PARTIAL"] } } },
    select: { productId: true, quantity: true, received: true },
  })
  const map = new Map<string, number>()
  for (const i of items) map.set(i.productId!, (map.get(i.productId!) ?? 0) + Math.max(0, i.quantity - (i.received ?? 0)))
  return map
}
