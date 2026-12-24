import "server-only"
import { expiringQuantity, OPEN_LOTS } from "@/lib/lots"
import { canUseFeature, effectivePlan } from "@/lib/plans"
import { db } from "@/lib/db"
import { addDays, formatDate, formatTime, monthName, startOfDay, startOfMonth, startOfWeek, toDateKey, zonedParts } from "@/lib/dates"
import { sendEmailBatch } from "@/lib/email"
import { dailySummaryEmail, expiringEmail, fiadoOverdueEmail, lowStockEmail, monthlyReportEmail, noSalesEmail, payablesEmail, weeklyEmptyEmail, weeklySummaryEmail } from "@/lib/email-templates"
import { formatMoney } from "@/lib/currency"
import { loansDue, taxesDue } from "@/server/queries/cashflow"
import { fixedDueBefore } from "@/server/fixed-expenses"
import { dueText, remindToday } from "@/lib/payment-reminders"
import { payablesDueBefore } from "@/server/queries/payables"
import { totalsBetween } from "@/server/queries/aggregates"
import { getDebtors, getOverdueDebtors } from "@/server/queries/fiado"
import { productStats } from "@/server/queries/reports"
import { getRadar } from "@/server/queries/radar"
import { notifyPeople, type PushMessage } from "@/server/push"
import { isServiceBusiness } from "@/lib/business-kind"

/** "1 producto vence", "3 materiales vencen", "2 cosas vencen". */
function expiryNoun(n: number, kind: "product" | "material" | "mix") {
  const [one, many] = kind === "material" ? ["material", "materiales"] : kind === "mix" ? ["cosa", "cosas"] : ["producto", "productos"]
  return n === 1 ? `1 ${one} vence` : `${n} ${many} vencen`
}

const DAY = 86_400_000
/** Días sin ventas antes de recordar, y cada cuánto se puede repetir el recordatorio. */
const NO_SALES_DAYS = 3
const NO_SALES_REPEAT_DAYS = 7
/** Negocios sin ventas hace más de esto se consideran inactivos: no se les insiste. */
const NO_SALES_MAX_DAYS = 45
/** Si los productos con stock bajo no cambian, el aviso se repite como máximo una vez por semana. */
const LOW_STOCK_REPEAT_DAYS = 7
const LOW_STOCK_MAX_ITEMS = 8
/** Productos por vencer: se avisa lo que vence en los próximos 7 días; si no cambia, se repite cada 3 días. */
const EXPIRY_DAYS = 7
const EXPIRY_REPEAT_DAYS = 3
const EXPIRY_MAX_ITEMS = 8
/** Fiado vencido: una vez por semana como máximo (antes si aparece alguien nuevo, pero nunca dos días seguidos). */
const FIADO_REPEAT_DAYS = 7
const FIADO_MIN_DAYS = 2
const FIADO_MAX_ITEMS = 8

type Email = Parameters<typeof sendEmailBatch>[0][number]

/**
 * Avisos por correo según lo que cada negocio activó en Configuración:
 * resumen semanal (los lunes), stock bajo y días sin ventas.
 * Se ejecuta una vez al día (Vercel Cron). Llegan al dueño y a los administradores.
 */
export async function sendBusinessAlerts(now = new Date(), businessId?: string) {
  const businesses = await db.business.findMany({
    where: { id: businessId, onboardingCompleted: true, settings: { isNot: null } },
    select: {
      id: true,
      name: true,
      currency: true,
      timezone: true,
      type: true,
      country: true,
      plan: true,
      planExpiresAt: true,
      settings: true,
      members: {
        where: { role: { in: ["OWNER", "ADMIN"] } },
        select: { user: { select: { id: true, name: true, email: true } } },
      },
    },
  })

  const emails: Email[] = []
  // Los mismos avisos llegan también al celular de quien los activó (se mandan todos al final).
  const pushes: { businessId: string; userIds: string[]; message: PushMessage }[] = []
  /** Lista corta para el texto del aviso: "A, B y 3 más". */
  const shortList = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(", ")} y ${names.length - 2} más` : names.join(" y "))
  const counts = { daily: 0, weekly: 0, monthly: 0, lowStock: 0, noSales: 0, payables: 0, expiring: 0, fiado: 0 }

  for (const b of businesses) {
    const s = b.settings!
    const recipients = b.members.map((m) => m.user)
    if (recipients.length === 0) continue
    const tz = b.timezone
    const push = (message: PushMessage) => pushes.push({ businessId: b.id, userIds: recipients.map((r) => r.id), message })
    const today = startOfDay(now, tz)

    // ─── Resumen semanal: todos los lunes, sí o sí, de la semana anterior (lunes a domingo) ──
    // Llega siempre (no depende de la opción de Configuración); si la semana estuvo vacía, invita a anotar.
    const p = zonedParts(now, tz)
    const isMonday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() === 1
    if (isMonday && (!s.lastWeeklySummaryAt || s.lastWeeklySummaryAt < today)) {
      const thisWeek = startOfWeek(now, tz)
      const from = addDays(thisWeek, -7, tz)
      const prevFrom = addDays(thisWeek, -14, tz)
      const [week, prev, stats, debts, products] = await Promise.all([
        totalsBetween(b.id, from, thisWeek),
        totalsBetween(b.id, prevFrom, from),
        productStats(b.id, from, thisWeek),
        getDebtors(b.id),
        db.product.findMany({ where: { businessId: b.id, active: true, trackStock: true }, select: { stock: true, minStock: true } }),
      ])
      await db.businessSettings.update({ where: { id: s.id }, data: { lastWeeklySummaryAt: now } })
      const lastDay = addDays(thisWeek, -1, tz)
      const weekLabel = `${formatDate(from, tz, { day: "numeric", month: "long" })} al ${formatDate(lastDay, tz, { day: "numeric", month: "long" })}`
      if (week.sales === 0 && week.expenses === 0) {
        for (const r of recipients) {
          emails.push({
            to: r.email,
            ...weeklyEmptyEmail({ name: r.name, businessName: b.name, weekLabel, currency: b.currency, debtTotal: debts.total, debtCount: debts.count }),
          })
        }
        counts.weekly++
      } else {
        const topProducts = [...stats].sort((a, c) => c.qty - a.qty).slice(0, 3).map((x) => ({ name: x.name, qty: x.qty }))
        for (const r of recipients) {
          emails.push({
            to: r.email,
            ...weeklySummaryEmail({
              name: r.name,
              businessName: b.name,
              weekLabel,
              currency: b.currency,
              sales: week.sales,
              salesCount: week.salesCount,
              expenses: week.expenses,
              profit: week.profit,
              prevSales: prev.sales,
              topProducts,
              debtTotal: debts.total,
              debtCount: debts.count,
              lowStockCount: products.filter((x) => x.stock <= x.minStock || x.stock <= 0).length,
            }),
          })
        }
        counts.weekly++
      }
    }

    // ─── Resumen del día anterior, si lo activaron. Un día sin movimiento no se avisa ──
    if (s.dailySummary && (!s.lastDailySummaryAt || s.lastDailySummaryAt < today)) {
      const from = addDays(today, -1, tz)
      const weekAgo = addDays(today, -8, tz)
      const [day, before, stats] = await Promise.all([totalsBetween(b.id, from, today), totalsBetween(b.id, weekAgo, addDays(weekAgo, 1, tz)), productStats(b.id, from, today)])
      await db.businessSettings.update({ where: { id: s.id }, data: { lastDailySummaryAt: now } })
      if (day.sales !== 0 || day.expenses !== 0) {
        const key = toDateKey(from, tz)
        const reportPath = `/dashboard/reportes?desde=${key}&hasta=${key}`
        const weekday = formatDate(from, tz, { weekday: "long" })
        // Los lunes ya llega el correo de la semana: ese día el resumen va solo a la app y al celular.
        if (!isMonday) {
          for (const r of recipients) {
            emails.push({
              to: r.email,
              ...dailySummaryEmail({
                name: r.name,
                businessName: b.name,
                dayLabel: formatDate(from, tz, { weekday: "long", day: "numeric", month: "long" }).replace(",", ""),
                weekday,
                currency: b.currency,
                sales: day.sales,
                salesCount: day.salesCount,
                expenses: day.expenses,
                profit: day.profit,
                prevSales: before.sales,
                topProducts: [...stats].sort((a, c) => c.qty - a.qty).slice(0, 3).map((x) => ({ name: x.name, qty: x.qty })),
                reportPath,
              }),
            })
          }
        }
        push({
          title: `📊 Ayer vendiste ${formatMoney(day.sales, b.currency)}`,
          body: `${day.salesCount} ${day.salesCount === 1 ? "venta" : "ventas"} y ${formatMoney(day.expenses, b.currency)} en gastos. ${before.sales > 0 ? `El ${weekday} anterior vendiste ${formatMoney(before.sales, b.currency)}.` : ""}`.trim(),
          url: reportPath,
          tag: `resumen-${b.id}`,
        })
        counts.daily++
      }
    }

    // ─── Informe del mes: los primeros 3 días (por si un día la tarea no corrió), solo si el mes tuvo movimiento ──
    const monthStart = startOfMonth(now, tz)
    if (s.monthlyReport && p.day <= 3 && (!s.lastMonthlyReportAt || s.lastMonthlyReportAt < monthStart)) {
      const from = startOfMonth(now, tz, -1)
      const month = await totalsBetween(b.id, from, monthStart)
      await db.businessSettings.update({ where: { id: s.id }, data: { lastMonthlyReportAt: now } })
      if (month.sales > 0 || month.expenses > 0) {
        const plan = effectivePlan(b)
        const [prev, stats, radar] = await Promise.all([
          totalsBetween(b.id, startOfMonth(now, tz, -2), from),
          productStats(b.id, from, monthStart),
          getRadar({ businessId: b.id, timezone: tz, currency: b.currency, plan, fiadoDays: s.fiadoDays }, now),
        ])
        for (const r of recipients) {
          emails.push({
            to: r.email,
            ...monthlyReportEmail({
              name: r.name,
              businessName: b.name,
              month: monthName(from, tz),
              previousMonth: monthName(startOfMonth(now, tz, -2), tz),
              currency: b.currency,
              sales: month.sales,
              salesCount: month.salesCount,
              expenses: month.expenses,
              profit: month.profit,
              prevSales: prev.sales,
              topProducts: [...stats].sort((a, c) => c.qty - a.qty).slice(0, 3).map((x) => ({ name: x.name, qty: x.qty })),
              alerts: radar.alerts.slice(0, 3),
              reportPath: `/dashboard/reportes?desde=${toDateKey(from, tz)}&hasta=${toDateKey(addDays(monthStart, -1, tz), tz)}`,
            }),
          })
        }
        counts.monthly++
      }
    }

    // ─── Agenda: las citas de hoy, al celular (dueño y administradores ven el total; cada profesional las suyas) ──
    if (isServiceBusiness(b.type) && canUseFeature(effectivePlan(b), "agenda")) {
      const todays = await db.appointment.findMany({
        where: { businessId: b.id, startAt: { gte: today, lt: addDays(today, 1, tz) }, status: { notIn: ["CANCELLED", "NO_SHOW", "DONE"] } },
        select: { startAt: true, customerName: true, serviceName: true, staffId: true },
        orderBy: { startAt: "asc" },
      })
      if (todays.length) {
        const first = (list: typeof todays) => `la primera a las ${formatTime(list[0].startAt, tz)} (${list[0].customerName}, ${list[0].serviceName})`
        const managers = recipients.map((r) => r.id)
        pushes.push({
          businessId: b.id,
          userIds: managers,
          message: { title: `📅 Hoy hay ${todays.length} cita${todays.length === 1 ? "" : "s"}`, body: first(todays), url: "/dashboard/agenda", tag: `agenda-${b.id}` },
        })
        const byStaff = new Map<string, typeof todays>()
        for (const a of todays) if (a.staffId && !managers.includes(a.staffId)) byStaff.set(a.staffId, [...(byStaff.get(a.staffId) ?? []), a])
        for (const [staffId, list] of byStaff) {
          pushes.push({
            businessId: b.id,
            userIds: [staffId],
            message: { title: `📅 Hoy tienes ${list.length} cita${list.length === 1 ? "" : "s"}`, body: first(list), url: "/dashboard/agenda", tag: `agenda-${b.id}` },
          })
        }
      }
    }

    // ─── Stock bajo: solo si cambió la lista o pasó una semana ────────────────
    if (s.lowStockAlerts && canUseFeature(effectivePlan(b), "inventory")) {
      const low = await db.product.findMany({
        where: { businessId: b.id, active: true, trackStock: true },
        select: { id: true, name: true, stock: true, minStock: true },
        orderBy: { stock: "asc" },
      })
      const items = low.filter((x) => x.stock <= 0 || x.stock <= x.minStock)
      const key = items.length ? items.map((x) => `${x.id}:${x.stock <= 0 ? "out" : "low"}`).sort().join(",") : null
      const stale = !s.lastLowStockAlertAt || now.getTime() - s.lastLowStockAlertAt.getTime() >= LOW_STOCK_REPEAT_DAYS * DAY
      if (key && (key !== s.lowStockAlertKey || stale)) {
        await db.businessSettings.update({ where: { id: s.id }, data: { lowStockAlertKey: key, lastLowStockAlertAt: now } })
        const shown = items.slice(0, LOW_STOCK_MAX_ITEMS).map((x) => ({ name: x.name, stock: x.stock }))
        for (const r of recipients) {
          emails.push({ to: r.email, ...lowStockEmail({ name: r.name, businessName: b.name, items: shown, more: items.length - shown.length }) })
        }
        const out = items.filter((x) => x.stock <= 0).length
        push({
          title: out ? `📦 Se ${out === 1 ? "agotó 1 producto" : `agotaron ${out} productos`}` : "📦 Stock bajo",
          body: shortList(items.map((x) => (x.stock <= 0 ? `${x.name} (agotado)` : `${x.name} (quedan ${x.stock})`))),
          url: "/dashboard/inventario",
          tag: `stock-${b.id}`,
        })
        counts.lowStock++
      } else if (!key && s.lowStockAlertKey) {
        // Ya repuso todo: la próxima vez que algo se acabe, avisamos al tiro.
        await db.businessSettings.update({ where: { id: s.id }, data: { lowStockAlertKey: null } })
      }
    }

    // ─── Por vencer: productos y materiales de recetas (todos los planes) ──
    if (s.expiryAlerts) {
      const until = addDays(today, EXPIRY_DAYS + 1, tz)
      const [soon, materials] = await Promise.all([
        db.product.findMany({
          where: { businessId: b.id, active: true, expiresAt: { not: null, lt: until } },
          select: { id: true, name: true, stock: true, trackStock: true, price: true, expiresAt: true, lots: OPEN_LOTS },
          orderBy: { expiresAt: "asc" },
        }),
        db.recipeMaterial.findMany({
          where: { businessId: b.id, expiresAt: { not: null, lt: until }, OR: [{ stock: null }, { stock: { gt: 0 } }] },
          select: { id: true, name: true, stock: true, packQty: true, packPrice: true, expiresAt: true },
        }),
      ])
      // Solo lo que todavía se puede vender o usar (con stock, o sin control de stock).
      const items = [
        ...soon
          .filter((x) => !x.trackStock || x.stock > 0)
          .map((x) => ({ ...x, stock: expiringQuantity(x, until) }))
          .map((x) => ({ ...x, value: x.trackStock ? Math.round(x.stock * x.price) : 0 })),
        // Los materiales se cuentan por su valor (lo que tienes × el precio del paquete), no por unidades.
        ...materials.map((m) => ({
          id: `material-${m.id}`,
          name: m.name,
          trackStock: false,
          stock: 0,
          price: 0,
          value: m.stock && m.packQty > 0 ? Math.round((m.stock * m.packPrice) / m.packQty) : 0,
          expiresAt: m.expiresAt,
        })),
      ].sort((x, y) => x.expiresAt!.getTime() - y.expiresAt!.getTime())
      const key = items.length ? items.map((x) => `${x.id}:${x.expiresAt!.toISOString().slice(0, 10)}`).sort().join(",") : null
      const stale = !s.lastExpiryAlertAt || now.getTime() - s.lastExpiryAlertAt.getTime() >= EXPIRY_REPEAT_DAYS * DAY
      if (key && (key !== s.expiryAlertKey || stale)) {
        await db.businessSettings.update({ where: { id: s.id }, data: { expiryAlertKey: key, lastExpiryAlertAt: now } })
        const shown = items.slice(0, EXPIRY_MAX_ITEMS).map((x) => ({
          name: x.name,
          units: x.trackStock ? x.stock : null,
          value: x.value,
          days: Math.round((startOfDay(x.expiresAt!, tz).getTime() - today.getTime()) / DAY),
        }))
        for (const r of recipients) {
          emails.push({ to: r.email, ...expiringEmail({ name: r.name, businessName: b.name, currency: b.currency, items: shown, more: items.length - shown.length }) })
        }
        const when = (d: number) => (d < 0 ? "vencido" : d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`)
        push({
          // "1 producto vence", "3 materiales vencen" o "4 cosas vencen" si hay de los dos.
          title: `⏰ ${expiryNoun(items.length, materials.length && soon.length ? "mix" : materials.length ? "material" : "product")} pronto`,
          body: shortList(shown.map((x) => `${x.name} (${when(x.days)})`)),
          url: "/dashboard/inventario",
          tag: `vence-${b.id}`,
        })
        counts.expiring++
      } else if (!key && s.expiryAlertKey) {
        await db.businessSettings.update({ where: { id: s.id }, data: { expiryAlertKey: null } })
      }
    }

    // ─── Fiado vencido: clientes que se pasaron del plazo de pago ────────────
    if (s.fiadoReminders && canUseFeature(effectivePlan(b), "customers")) {
      const overdue = await getOverdueDebtors(b.id, s.fiadoDays, now)
      const key = overdue.length ? overdue.map((x) => x.id).sort().join(",") : null
      const since = s.lastFiadoReminderAt ? now.getTime() - s.lastFiadoReminderAt.getTime() : Infinity
      const changed = key !== s.fiadoReminderKey && overdue.some((x) => !(s.fiadoReminderKey ?? "").split(",").includes(x.id))
      if (key && (since >= FIADO_REPEAT_DAYS * DAY || (changed && since >= FIADO_MIN_DAYS * DAY))) {
        await db.businessSettings.update({ where: { id: s.id }, data: { fiadoReminderKey: key, lastFiadoReminderAt: now } })
        const shown = overdue.slice(0, FIADO_MAX_ITEMS).map((x) => ({ name: x.name, balance: x.overdue, days: x.days }))
        for (const r of recipients) {
          emails.push({
            to: r.email,
            ...fiadoOverdueEmail({ name: r.name, businessName: b.name, currency: b.currency, days: s.fiadoDays, items: shown, more: overdue.length - shown.length }),
          })
        }
        const owed = overdue.reduce((sum, x) => sum + x.overdue, 0)
        push({
          title: `📒 Fiado por cobrar: ${formatMoney(owed, b.currency)}`,
          body: `${shortList(overdue.map((x) => x.name))} ${overdue.length === 1 ? "se pasó" : "se pasaron"} del plazo de ${s.fiadoDays} días. Toca para cobrar por WhatsApp.`,
          url: "/dashboard/clientes",
          tag: `fiado-${b.id}`,
        })
        counts.fiado++
      } else if (!key && s.fiadoReminderKey) {
        await db.businessSettings.update({ where: { id: s.id }, data: { fiadoReminderKey: null } })
      }
    }

    // ─── Días sin ventas (solo negocios que ya venían registrando) ───────────
    if (s.noSalesReminder) {
      const last = await db.sale.findFirst({ where: { businessId: b.id }, orderBy: { date: "desc" }, select: { date: true } })
      if (last) {
        const days = Math.floor((today.getTime() - startOfDay(last.date, tz).getTime()) / DAY)
        const remindedAfterLastSale = s.lastNoSalesReminderAt && s.lastNoSalesReminderAt > last.date
        const recentlyReminded = s.lastNoSalesReminderAt && now.getTime() - s.lastNoSalesReminderAt.getTime() < NO_SALES_REPEAT_DAYS * DAY
        if (days >= NO_SALES_DAYS && days <= NO_SALES_MAX_DAYS && !(remindedAfterLastSale && recentlyReminded)) {
          await db.businessSettings.update({ where: { id: s.id }, data: { lastNoSalesReminderAt: now } })
          for (const r of recipients) emails.push({ to: r.email, ...noSalesEmail({ name: r.name, businessName: b.name, days }) })
          counts.noSales++
        }
      }
    }

    // ─── Pagos por vencer: con la anticipación que eligió el negocio, otra vez el mismo día, y los atrasados cada 3 días ──
    if (s.paymentReminders) {
      const lead = s.paymentReminderDays
      const until = addDays(today, lead + 1, tz)
      const plan = effectivePlan(b)
      const cashCtx = { businessId: b.id, timezone: tz, business: { country: b.country }, settings: s }
      const [suppliers, fixed, loans, taxes] = await Promise.all([
        payablesDueBefore(b.id, until),
        fixedDueBefore(b.id, until, tz),
        canUseFeature(plan, "balance") ? loansDue(cashCtx, until, now) : [],
        canUseFeature(plan, "cashflowPlus") ? taxesDue(cashCtx, until, now) : [],
      ])
      const toRemind = suppliers.filter((x) => remindToday(x.dueDate, x.remindedAt, lead, now, tz))
      // Lo que no es de proveedores no guarda su propio aviso: se compara con la última revisión.
      const others = [
        // El día que toca, los gastos fijos ya se anotan solos o piden confirmar el monto (runFixedExpenses).
        ...fixed.filter((f) => startOfDay(f.dueDate, tz) > today).map((f) => ({ description: f.description, amount: f.amount, dueDate: f.dueDate, url: "/dashboard/gastos" })),
        ...loans.map((l) => ({ ...l, url: "/dashboard/balance" })),
        ...taxes.map((t) => ({ ...t, url: "/dashboard/resultados" })),
      ].filter((x) => remindToday(x.dueDate, s.lastPaymentReminderAt, lead, now, tz))
      await db.businessSettings.update({ where: { id: s.id }, data: { lastPaymentReminderAt: now } })
      if (toRemind.length || others.length) {
        const all = [...toRemind.map((x) => ({ description: x.description, supplier: x.supplier?.name ?? null, amount: x.amount, dueDate: x.dueDate, url: "/dashboard/proveedores#pagos" })), ...others.map((x) => ({ ...x, supplier: null }))].sort((x, y) => x.dueDate.getTime() - y.dueDate.getTime())
        const items = all.map((x) => {
          const days = Math.round((startOfDay(x.dueDate, tz).getTime() - today.getTime()) / DAY)
          return { description: x.description, supplier: x.supplier, amount: formatMoney(x.amount, b.currency), when: dueText(days), overdue: days < 0 }
        })
        // Si todos se resuelven en la misma pantalla, el aviso lleva ahí; si no, a los próximos pagos de Inicio.
        const url = all.every((x) => x.url === all[0].url) ? all[0].url : "/dashboard#caja"
        if (toRemind.length) await db.payable.updateMany({ where: { id: { in: toRemind.map((x) => x.id) } }, data: { remindedAt: now } })
        for (const r of recipients) emails.push({ to: r.email, ...payablesEmail({ name: r.name, businessName: b.name, items, path: url, suppliers: toRemind.length > 0 }) })
        const late = items.filter((x) => x.overdue).length
        push({
          title: late ? `🧾 ${late === 1 ? "Tienes 1 pago atrasado" : `Tienes ${late} pagos atrasados`}` : `🧾 ${items.length === 1 ? "Pago" : `${items.length} pagos`} por vencer`,
          body: shortList(items.map((x) => `${x.supplier ?? x.description} ${x.amount} (${x.when})`)),
          url,
          tag: `pagos-${b.id}`,
        })
        counts.payables++
      }
    }
  }

  const result = emails.length ? await sendEmailBatch(emails) : { sent: 0, failed: 0 }
  for (const p of pushes) await notifyPeople(p.businessId, p.userIds, p.message)
  return { businesses: businesses.length, ...counts, ...result }
}
