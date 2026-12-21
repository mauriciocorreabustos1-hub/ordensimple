import "server-only"
import type { PaymentMethod } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import type { SplitMove, SplitPart } from "@/lib/split-payment"
import type { Tx } from "@/server/sale-core"

/** Para leer las partes de una venta junto con ella (ver `salePartsOf`). */
export const SPLIT_SELECT = {
  payments: { select: { method: true, amount: true } },
  downPayments: { select: { paymentMethod: true, amount: true } },
} as const

/** Guarda (o reemplaza) las partes de una venta. En una venta fiada, lo pagado ahora queda como abono de esa venta. */
export async function saveSplit(
  tx: Tx,
  sale: { id: string; businessId: string; customerId: string | null; date: Date; createdById: string },
  main: PaymentMethod,
  parts: SplitPart[],
) {
  await tx.salePayment.deleteMany({ where: { saleId: sale.id } })
  await tx.customerPayment.deleteMany({ where: { saleId: sale.id, businessId: sale.businessId } })
  if (!parts.length) return
  if (main !== "FIADO") {
    await tx.salePayment.createMany({ data: parts.map((p) => ({ saleId: sale.id, method: p.method, amount: p.amount })) })
    return
  }
  const { customerId } = sale
  if (!customerId) return
  await tx.customerPayment.createMany({
    data: parts.map((p) => ({
      businessId: sale.businessId,
      customerId,
      saleId: sale.id,
      amount: p.amount,
      paymentMethod: p.method,
      date: sale.date,
      note: "Pagó al llevárselo",
      createdById: sale.createdById,
    })),
  })
}

/**
 * Lo que se pagó con un medio distinto del principal entre dos instantes, para corregir las sumas por medio de pago.
 * Todo lo que separe ventas por medio de pago tiene que pasar por aquí.
 */
export async function splitMoves(businessId: string, from: Date, to: Date, client: Pick<typeof db, "$queryRaw"> = db): Promise<SplitMove[]> {
  const rows = await client.$queryRaw<{ from: PaymentMethod; to: PaymentMethod; amount: bigint | number; count: bigint | number }[]>`
    SELECT s."paymentMethod" AS "from", p."method" AS "to", SUM(p."amount") AS amount, COUNT(*) AS count
    FROM "sale_payment" p JOIN "sale" s ON s."id" = p."saleId"
    WHERE s."businessId" = ${businessId} AND s."date" >= ${from} AND s."date" < ${to}
    GROUP BY 1, 2`
  return rows.map((r) => ({ from: r.from, to: r.to, amount: Number(r.amount), count: Number(r.count) }))
}
