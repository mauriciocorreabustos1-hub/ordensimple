"use server"

import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { formatMoney } from "@/lib/currency"
import { addDays, formatDate, formatTime, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { canUseFeature } from "@/lib/plans"
import { can } from "@/lib/roles"
import { formatQuantity } from "@/lib/units"
import { requireBusiness } from "@/server/session"

export type SearchHit = { id: string; group: "Productos" | "Clientes" | "Proveedores" | "Ventas" | "Pedidos web" | "Citas" | "Cotizaciones" | "Por pagar" | "Gastos"; title: string; detail: string; href: string }

const LIMIT = 5
/** Los mismos días que muestra la pantalla de Pedidos web. */
const WEB_ORDER_DAYS = 7

/**
 * Busca en los datos del negocio: todas las palabras, en cualquier orden y sin importar tildes. Cada quien encuentra
 * solo lo que su rol y su plan le dejan abrir.
 */
export async function searchBusiness(text: string): Promise<SearchHit[]> {
  const ctx = await requireBusiness()
  const parsed = z.string().trim().min(2).max(60).safeParse(text)
  if (!parsed.success) return []
  const words = parsed.data
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/\s+/)
    .slice(0, 6)
    .map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`)
  const plain = (sql: Prisma.Sql) => Prisma.sql`translate(lower(${sql}), 'áéíóúüñàèìòùâêîôûãõç', 'aeiouunaeiouaeiouaoc')`
  const matches = (...columns: Prisma.Sql[]) => {
    const all = plain(Prisma.sql`concat_ws(' ', ${Prisma.join(columns)})`)
    return Prisma.join(words.map((w) => Prisma.sql`${all} LIKE ${w}`), " AND ")
  }
  const { businessId, currency, timezone } = ctx
  const plan = ctx.business.plan
  const manage = can(ctx.role, "products:manage")
  const none = Promise.resolve([])

  // "12.500" o "$12500" también busca por monto exacto.
  const digits = parsed.data.replace(/[$.\s]/g, "")
  const amount = /^\d{3,9}$/.test(digits) ? Number(digits) : -1
  const store = canUseFeature(plan, "store")
  const agenda = canUseFeature(plan, "agenda")
  const buying = canUseFeature(plan, "suppliers") && can(ctx.role, "suppliers:manage")

  const [products, customers, suppliers, sales, webOrders, appointments, quotes, payables, expenses] = await Promise.all([
    db.$queryRaw<{ id: string; name: string; price: number; stock: number; trackStock: boolean; saleUnit: string; isService: boolean }[]>`
      SELECT p."id", p."name", p."price", p."stock", p."trackStock", p."saleUnit", p."isService" FROM "product" p
      WHERE p."businessId" = ${businessId} AND (p."active" OR ${manage})
        AND (${matches(Prisma.sql`p."name"`, Prisma.sql`p."sku"`)} OR EXISTS (SELECT 1 FROM "product_barcode" b WHERE b."productId" = p."id" AND lower(b."code") = lower(${parsed.data})))
      ORDER BY p."active" DESC, p."name" LIMIT ${LIMIT}`,
    canUseFeature(plan, "customers")
      ? db.$queryRaw<{ id: string; name: string; phone: string | null }[]>`
          SELECT "id", "name", "phone" FROM "customer" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"name"`, Prisma.sql`"phone"`, Prisma.sql`"email"`)} ORDER BY "name" LIMIT ${LIMIT}`
      : none,
    buying
      ? db.$queryRaw<{ id: string; name: string; phone: string | null }[]>`
          SELECT "id", "name", "phone" FROM "supplier" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"name"`, Prisma.sql`"phone"`)} ORDER BY "name" LIMIT ${LIMIT}`
      : none,
    db.$queryRaw<{ id: string; total: number; date: Date; what: string | null; customer: string | null; isReturn: boolean }[]>`
      SELECT s."id", s."total", s."date", s."returnOfId" IS NOT NULL AS "isReturn", c."name" AS "customer",
        (SELECT string_agg(i."description", ', ' ORDER BY i."createdAt", i."id") FROM "sale_item" i WHERE i."saleId" = s."id") AS "what"
      FROM "sale" s LEFT JOIN "customer" c ON c."id" = s."customerId"
      WHERE s."businessId" = ${businessId}
        AND (abs(s."total") = ${amount} OR (${matches(Prisma.sql`c."name"`, Prisma.sql`s."note"`)}) OR EXISTS (SELECT 1 FROM "sale_item" i WHERE i."saleId" = s."id" AND ${matches(Prisma.sql`i."description"`)}))
      ORDER BY s."date" DESC LIMIT ${LIMIT}`,
    store
      ? db.$queryRaw<{ id: string; customerName: string; total: number; createdAt: Date }[]>`
          SELECT "id", "customerName", "total", "createdAt" FROM "web_order"
          WHERE "businessId" = ${businessId} AND ("status" = 'NEW' OR "createdAt" >= ${addDays(new Date(), -WEB_ORDER_DAYS, timezone)}) AND ("total" = ${amount} OR (${matches(Prisma.sql`"customerName"`, Prisma.sql`"customerPhone"`, Prisma.sql`'pedido web'`)}))
          ORDER BY "createdAt" DESC LIMIT ${LIMIT}`
      : none,
    agenda
      ? db.$queryRaw<{ id: string; customerName: string; serviceName: string; startAt: Date }[]>`
          SELECT "id", "customerName", "serviceName", "startAt" FROM "appointment"
          WHERE "businessId" = ${businessId} AND "status" <> 'CANCELLED' AND ${matches(Prisma.sql`"customerName"`, Prisma.sql`"customerPhone"`, Prisma.sql`"serviceName"`)}
          ORDER BY abs(extract(epoch FROM "startAt" - now()::timestamp)) LIMIT ${LIMIT}`
      : none,
    canUseFeature(plan, "quotes")
      ? db.$queryRaw<{ id: string; number: number; customerName: string; total: number }[]>`
          SELECT "id", "number", "customerName", "total" FROM "quote" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"customerName"`, Prisma.sql`'cotizacion'`, Prisma.sql`"number"::text`)} ORDER BY "createdAt" DESC LIMIT ${LIMIT}`
      : none,
    buying
      ? db.$queryRaw<{ id: string; description: string; owed: number; dueDate: Date; supplier: string | null }[]>`
          SELECT p."id", p."description", p."amount" - p."paidAmount" AS "owed", p."dueDate", s."name" AS "supplier" FROM "payable" p LEFT JOIN "supplier" s ON s."id" = p."supplierId"
          WHERE p."businessId" = ${businessId} AND p."paidAt" IS NULL AND (p."amount" - p."paidAmount" = ${amount} OR (${matches(Prisma.sql`p."description"`, Prisma.sql`s."name"`)}))
          ORDER BY p."dueDate" LIMIT ${LIMIT}`
      : none,
    db.$queryRaw<{ id: string; description: string; amount: number; date: Date }[]>`
      SELECT "id", "description", "amount", "date" FROM "expense" WHERE "businessId" = ${businessId} AND ("amount" = ${amount} OR (${matches(Prisma.sql`"description"`)})) ORDER BY "date" DESC LIMIT ${LIMIT}`,
  ])

  const money = (n: number) => formatMoney(n, currency)
  return [
    ...products.map((p): SearchHit => ({
      id: p.id,
      group: "Productos",
      title: p.name,
      detail: [money(p.price), p.trackStock && !p.isService ? (p.stock > 0 ? `quedan ${formatQuantity(p.stock, p.saleUnit)}` : "sin stock") : null].filter(Boolean).join(", "),
      href: !manage ? "/dashboard/inventario" : p.isService ? "/dashboard/servicios" : `/dashboard/productos?q=${encodeURIComponent(p.name)}`,
    })),
    ...customers.map((c): SearchHit => ({ id: c.id, group: "Clientes", title: c.name, detail: c.phone ?? "", href: `/dashboard/clientes/${c.id}` })),
    ...suppliers.map((s): SearchHit => ({ id: s.id, group: "Proveedores", title: s.name, detail: s.phone ?? "", href: `/dashboard/proveedores/${s.id}` })),
    ...sales.map((s): SearchHit => {
      const day = toDateKey(s.date, timezone)
      return { id: s.id, group: "Ventas", title: `${s.isReturn ? "Devolución: " : ""}${s.what || s.customer || "Venta"}`.slice(0, 120), detail: [s.what ? s.customer : null, money(s.total), formatDate(s.date, timezone)].filter(Boolean).join(", "), href: `/dashboard/ventas?desde=${day}&hasta=${day}` }
    }),
    ...webOrders.map((o): SearchHit => ({ id: o.id, group: "Pedidos web", title: `Pedido de ${o.customerName}`, detail: `${money(o.total)}, ${formatDate(o.createdAt, timezone)}`, href: "/dashboard/pedidos" })),
    ...appointments.map((a): SearchHit => ({ id: a.id, group: "Citas", title: `${a.customerName}, ${a.serviceName}`, detail: `${formatDate(a.startAt, timezone)}, ${formatTime(a.startAt, timezone)}`, href: `/dashboard/agenda?dia=${toDateKey(a.startAt, timezone)}` })),
    ...quotes.map((q): SearchHit => ({ id: q.id, group: "Cotizaciones", title: `Cotización ${q.number}, ${q.customerName}`, detail: money(q.total), href: `/dashboard/cotizaciones#cotizacion-${q.id}` })),
    ...payables.map((p): SearchHit => ({ id: p.id, group: "Por pagar", title: p.supplier ? `${p.description}, ${p.supplier}` : p.description, detail: `${money(p.owed)}, vence el ${formatDate(p.dueDate, timezone)}`, href: "/dashboard/proveedores#pagos" })),
    ...expenses.map((e): SearchHit => {
      const day = toDateKey(e.date, timezone)
      return { id: e.id, group: "Gastos", title: e.description, detail: `${money(e.amount)}, ${formatDate(e.date, timezone)}`, href: `/dashboard/gastos?desde=${day}&hasta=${day}` }
    }),
  ]
}
