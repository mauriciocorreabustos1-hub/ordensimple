"use server"

import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { formatMoney } from "@/lib/currency"
import { formatDate, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { canUseFeature } from "@/lib/plans"
import { can } from "@/lib/roles"
import { formatQuantity } from "@/lib/units"
import { requireBusiness } from "@/server/session"

export type SearchHit = { id: string; group: "Productos" | "Clientes" | "Proveedores" | "Cotizaciones" | "Gastos"; title: string; detail: string; href: string }

const LIMIT = 5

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

  const [products, customers, suppliers, quotes, expenses] = await Promise.all([
    db.$queryRaw<{ id: string; name: string; price: number; stock: number; trackStock: boolean; saleUnit: string; isService: boolean }[]>`
      SELECT p."id", p."name", p."price", p."stock", p."trackStock", p."saleUnit", p."isService" FROM "product" p
      WHERE p."businessId" = ${businessId} AND (p."active" OR ${manage})
        AND (${matches(Prisma.sql`p."name"`, Prisma.sql`p."sku"`)} OR EXISTS (SELECT 1 FROM "product_barcode" b WHERE b."productId" = p."id" AND lower(b."code") = lower(${parsed.data})))
      ORDER BY p."active" DESC, p."name" LIMIT ${LIMIT}`,
    canUseFeature(plan, "customers")
      ? db.$queryRaw<{ id: string; name: string; phone: string | null }[]>`
          SELECT "id", "name", "phone" FROM "customer" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"name"`, Prisma.sql`"phone"`, Prisma.sql`"email"`)} ORDER BY "name" LIMIT ${LIMIT}`
      : none,
    canUseFeature(plan, "suppliers") && can(ctx.role, "suppliers:manage")
      ? db.$queryRaw<{ id: string; name: string; phone: string | null }[]>`
          SELECT "id", "name", "phone" FROM "supplier" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"name"`, Prisma.sql`"phone"`)} ORDER BY "name" LIMIT ${LIMIT}`
      : none,
    canUseFeature(plan, "quotes")
      ? db.$queryRaw<{ id: string; number: number; customerName: string; total: number }[]>`
          SELECT "id", "number", "customerName", "total" FROM "quote" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"customerName"`, Prisma.sql`'cotizacion'`, Prisma.sql`"number"::text`)} ORDER BY "createdAt" DESC LIMIT ${LIMIT}`
      : none,
    db.$queryRaw<{ id: string; description: string; amount: number; date: Date }[]>`
      SELECT "id", "description", "amount", "date" FROM "expense" WHERE "businessId" = ${businessId} AND ${matches(Prisma.sql`"description"`)} ORDER BY "date" DESC LIMIT ${LIMIT}`,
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
    ...quotes.map((q): SearchHit => ({ id: q.id, group: "Cotizaciones", title: `Cotización ${q.number}, ${q.customerName}`, detail: money(q.total), href: `/dashboard/cotizaciones#cotizacion-${q.id}` })),
    ...expenses.map((e): SearchHit => {
      const day = toDateKey(e.date, timezone)
      return { id: e.id, group: "Gastos", title: e.description, detail: `${money(e.amount)}, ${formatDate(e.date, timezone)}`, href: `/dashboard/gastos?desde=${day}&hasta=${day}` }
    }),
  ]
}
