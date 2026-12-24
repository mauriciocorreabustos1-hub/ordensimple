import "server-only"
import { db } from "@/lib/db"
import { addDays, formatDate, startOfDay, startOfMonth, toMonthKey, zonedParts } from "@/lib/dates"
import { ppmAmount, vatInfo } from "@/lib/vat"
import { getCashOnHand, taxesDue as upcomingTaxes } from "@/server/queries/cashflow"
import { getDebtors } from "@/server/queries/fiado"
import { getInventory } from "@/server/queries/inventory"
import { getYearSummary } from "@/server/queries/results"
import type { BusinessContext } from "@/server/session"

/**
 * Balance simple: lo que el negocio tiene menos lo que debe, con los datos que ya están en la app.
 * La plata en caja y banco parte de lo que el dueño declaró y se sigue sola con ventas cobradas,
 * abonos, gastos y retiros. Es aproximado: no reemplaza la contabilidad.
 */
export async function getBalance(ctx: BusinessContext, now = new Date()) {
  const { businessId, timezone } = ctx
  const s = ctx.settings
  const today = zonedParts(now, timezone)
  const monthStart = startOfMonth(now, timezone)
  const vat = vatInfo(ctx.business.country)
  const chargesVat = Boolean(vat && s.chargesVat)
  const since = s.openingCashAt ?? null

  const [inventory, debtors, payables, loans, year, cash, monthWithdrawals, recentWithdrawals, history, taxesAhead] =
    await Promise.all([
      getInventory(businessId, timezone, now),
      getDebtors(businessId),
      db.payable.aggregate({ where: { businessId, paidAt: null }, _sum: { amount: true, paidAmount: true }, _count: true }),
      db.loan.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } }),
      getYearSummary(businessId, today.year, today.month, timezone, chargesVat ? vat!.rate : null),
      getCashOnHand(businessId, s),
      db.ownerWithdrawal.findMany({ where: { businessId, date: { gte: monthStart } }, orderBy: { date: "desc" } }),
      db.$queryRaw<{ month: string; total: bigint }[]>`
        SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE ${timezone}, 'YYYY-MM') AS month, SUM("amount") AS total
        FROM "owner_withdrawal" WHERE "businessId" = ${businessId} AND "date" >= ${startOfMonth(now, timezone, -5)} AND "kind" IN ('MONEY', 'GOODS')
        GROUP BY month ORDER BY month`,
      db.balanceSnapshot.findMany({ where: { businessId }, orderBy: { month: "desc" }, take: 12 }),
      upcomingTaxes(ctx, addDays(startOfDay(now, timezone), 60, timezone), now),
    ])

  const row = year.rows[today.month - 1]
  const ppm = chargesVat && ctx.business.country === "CL" ? ppmAmount(row.s.netSales, s.ppmRate) : 0
  // La retención de honorarios se paga en el F29 aunque el negocio no cobre IVA.
  const taxesDue = (chargesVat ? row.vatToPay + ppm : 0) + row.s.withholding
  const vatInFavor = chargesVat ? row.carryOut : 0

  const last = today.month === 1 ? { year: today.year - 1, month: 12 } : { year: today.year, month: today.month - 1 }
  const lastMonthTax = taxesAhead.find((t) => t.id === `tax-${last.year}-${last.month}`)

  const assets = [
    { key: "cash", label: "Dinero en caja y banco", value: cash ?? 0, missing: cash === null, href: null as string | null },
    { key: "stock", label: "Mercadería en bodega (al costo)", value: inventory.value, href: "/dashboard/inventario" },
    { key: "fiado", label: "Fiado por cobrar", value: debtors.total, href: "/dashboard/clientes?segmento=deben" },
    ...(vatInFavor ? [{ key: "vat", label: `${vat!.label} a favor`, value: vatInFavor, href: "/dashboard/resultados" }] : []),
  ]
  const liabilities = [
    { key: "payables", label: "Facturas por pagar a proveedores", value: (payables._sum.amount ?? 0) - (payables._sum.paidAmount ?? 0), href: "/dashboard/proveedores#pagos" },
    ...(chargesVat ? [{ key: "taxes", label: ctx.business.country === "CL" ? "IVA + PPM de este mes" : `${vat!.label} de este mes`, value: taxesDue, href: "/dashboard/resultados" }] : []),
    // El impuesto del mes pasado se debe hasta que vence, aunque ya haya empezado otro mes.
    ...(lastMonthTax ? [{ key: "last-taxes", label: lastMonthTax.description, value: lastMonthTax.amount, href: "/dashboard/resultados" }] : []),
    { key: "loans", label: "Préstamos y deudas", value: loans.reduce((sum, l) => sum + l.balance, 0), href: "#prestamos" },
  ]
  const totalAssets = assets.reduce((sum, a) => sum + a.value, 0)
  const totalLiabilities = liabilities.reduce((sum, l) => sum + l.value, 0)

  // Foto del mes (la última vez que se miró): sirve para ver cómo cambia mes a mes.
  const month = toMonthKey(now, timezone)
  await db.balanceSnapshot
    .upsert({
      where: { businessId_month: { businessId, month } },
      create: { businessId, month, assets: totalAssets, liabilities: totalLiabilities },
      update: { assets: totalAssets, liabilities: totalLiabilities },
    })
    .catch(() => {})
  const snapshots = [{ month, assets: totalAssets, liabilities: totalLiabilities }, ...history.filter((h) => h.month !== month)]
    .slice(0, 12)
    .reverse()
    .map((h) => {
      const [y, m] = h.month.split("-").map(Number)
      return { month: h.month, label: formatDate(new Date(Date.UTC(y, m - 1, 15)), "UTC", { month: "short" }).replace(".", ""), net: h.assets - h.liabilities }
    })

  const withdrawnThisMonth = monthWithdrawals.filter((w) => w.kind === "MONEY" || w.kind === "GOODS").reduce((sum, w) => sum + w.amount, 0)
  const depositedThisMonth = monthWithdrawals.filter((w) => w.kind === "DEPOSIT").reduce((sum, w) => sum + w.amount, 0)
  // Utilidad del mes: la de Resultados (sin IVA, con costo de venta).
  const profit = row.s.profit

  return {
    assets,
    liabilities,
    totalAssets,
    totalLiabilities,
    net: totalAssets - totalLiabilities,
    cashSince: since,
    loans,
    /** Cuotas pagadas este mes. */
    loanPayments: monthWithdrawals.filter((w) => w.kind === "LOAN"),
    snapshots,
    withdrawals: {
      list: monthWithdrawals.filter((w) => w.kind !== "LOAN"),
      total: withdrawnThisMonth,
      deposited: depositedThisMonth,
      profit,
      leftInBusiness: profit - withdrawnThisMonth,
      salary: s.ownerSalary ?? null,
      byMonth: recentWithdrawals.map((r) => ({ month: r.month, total: Number(r.total) })),
    },
    /** Días que faltan para la próxima cuota de cada préstamo (si tiene día de pago). */
    nextDue: (dueDay: number | null) => {
      if (!dueDay) return null
      const d = new Date(Date.UTC(today.year, today.month - 1, Math.min(dueDay, 28)))
      const target = today.day <= dueDay ? d : new Date(Date.UTC(today.year, today.month, Math.min(dueDay, 28)))
      return Math.round((target.getTime() - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000)
    },
  }
}

export type BalanceData = Awaited<ReturnType<typeof getBalance>>
