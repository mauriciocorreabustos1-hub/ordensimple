import "server-only"
import { cache } from "react"
import { db } from "@/lib/db"
import { applyMoves } from "@/lib/split-payment"
import { splitMoves } from "@/server/split-payment"
import { cardFeeRate, hasCardFees, NO_CARD_FEES, type CardFees } from "@/lib/card-fees"

/** La comisión de la máquina de tarjetas que anotó el negocio (una consulta por petición). */
export const cardFeesOf = cache(async (businessId: string): Promise<CardFees> => {
  const s = await db.businessSettings.findUnique({ where: { businessId }, select: { cardFeeDebit: true, cardFeeCredit: true } })
  return s ? { debit: s.cardFeeDebit, credit: s.cardFeeCredit } : NO_CARD_FEES
})

/**
 * Lo que se quedó la máquina con los pagos con débito y crédito entre dos instantes [from, to), con la comisión
 * que el negocio tiene anotada hoy. Las devoluciones con tarjeta (ventas en negativo) la rebajan.
 */
export async function cardFeesBetween(businessId: string, from: Date, to: Date) {
  const fees = await cardFeesOf(businessId)
  if (!hasCardFees(fees)) return 0
  const [groups, moves] = await Promise.all([
    db.sale.groupBy({ by: ["paymentMethod"], where: { businessId, date: { gte: from, lt: to } }, _sum: { total: true } }),
    splitMoves(businessId, from, to),
  ])
  const rows = applyMoves(groups.map((g) => ({ method: g.paymentMethod, total: g._sum.total ?? 0, count: 0 })), moves)
  return Math.max(0, Math.round(rows.reduce((s, r) => s + (r.total * cardFeeRate(r.method, fees)) / 100, 0)))
}

/** Lo mismo, separado por día ("YYYY-MM-DD") o mes ("YYYY-MM") en la zona horaria del negocio. */
export async function cardFeesSeries(businessId: string, from: Date, to: Date, timezone: string, unit: "day" | "month") {
  const fees = await cardFeesOf(businessId)
  if (!hasCardFees(fees)) return new Map<string, number>()
  const rows = await db.$queryRaw<{ bucket: string; total: bigint | number | null }[]>`
    SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, ${unit === "day" ? "YYYY-MM-DD" : "YYYY-MM"}) AS bucket,
           SUM(CASE WHEN "method" = 'DEBIT' THEN "amount" * ${fees.debit}::float8 ELSE "amount" * ${fees.credit}::float8 END) / 100 AS total
    FROM (
      SELECT "date", "paymentMethod" AS "method", "total" AS "amount" FROM "sale"
      WHERE "businessId" = ${businessId} AND "date" >= ${from} AND "date" < ${to}
      UNION ALL
      -- Pagos divididos: cada parte pasa del medio principal al que se usó.
      SELECT s."date", p."method", p."amount" FROM "sale_payment" p JOIN "sale" s ON s."id" = p."saleId"
      WHERE s."businessId" = ${businessId} AND s."date" >= ${from} AND s."date" < ${to}
      UNION ALL
      SELECT s."date", s."paymentMethod", -p."amount" FROM "sale_payment" p JOIN "sale" s ON s."id" = p."saleId"
      WHERE s."businessId" = ${businessId} AND s."date" >= ${from} AND s."date" < ${to}
    ) t
    WHERE "method" IN ('DEBIT', 'CREDIT')
    GROUP BY bucket`
  return new Map(rows.map((r) => [r.bucket, Math.max(0, Math.round(Number(r.total ?? 0)))] as const).filter(([, fee]) => fee > 0))
}

/** Comisiones de las ventas anotadas desde un momento (por cuándo se anotaron, como el saldo de caja y banco). */
export async function cardFeesSince(businessId: string, since: Date) {
  const fees = await cardFeesOf(businessId)
  if (!hasCardFees(fees)) return 0
  const [row] = await db.$queryRaw<{ total: number | null }[]>`
    SELECT SUM("amount" * CASE "method" WHEN 'DEBIT' THEN ${fees.debit}::float8 WHEN 'CREDIT' THEN ${fees.credit}::float8 ELSE 0 END) / 100 AS total
    FROM (
      SELECT "paymentMethod" AS "method", "total" AS "amount" FROM "sale" WHERE "businessId" = ${businessId} AND "createdAt" >= ${since}
      UNION ALL
      SELECT p."method", p."amount" FROM "sale_payment" p JOIN "sale" s ON s."id" = p."saleId" WHERE s."businessId" = ${businessId} AND s."createdAt" >= ${since}
      UNION ALL
      SELECT s."paymentMethod", -p."amount" FROM "sale_payment" p JOIN "sale" s ON s."id" = p."saleId" WHERE s."businessId" = ${businessId} AND s."createdAt" >= ${since}
    ) t`
  return Math.max(0, Math.round(Number(row?.total ?? 0)))
}


