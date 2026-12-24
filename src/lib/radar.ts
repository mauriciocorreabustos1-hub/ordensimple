import { percentChange, priceForMargin } from "@/lib/calculations"
import { formatMoney, formatPercent } from "@/lib/currency"
import { formatQuantity } from "@/lib/units"

// OrdenRadar: convierte los números del negocio en avisos con algo concreto que hacer. Solo reglas, sin base de datos.

export type RadarAlert = {
  id: string
  kind: "ventas" | "stock" | "pagos" | "fiado" | "margen" | "resultado" | "vence" | "parado"
  /** urgente: ya está costando plata. atento: conviene verlo pronto. */
  level: "urgente" | "atento"
  title: string
  detail: string
  /** Plata en juego, para ordenar (en la unidad mínima de la moneda). */
  amount: number
  href: string
  action: string
}

/** Margen bajo el cual avisamos (0,15 = 15 %), y el que se propone al sugerir un precio (en %). */
export const LOW_MARGIN = 0.15
export const TARGET_MARGIN = 30
/** Con menos de estos días de stock al ritmo actual, hay que pedir. */
export const STOCK_DAYS = 7
/** Caída de ventas para avisar, y mínimo de ventas para que la comparación signifique algo. */
export const SALES_DROP = 0.2
export const MIN_PREVIOUS_SALES = 20

const days = (n: number) => `${n} ${n === 1 ? "día" : "días"}`
const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(", ")} y ${list.length - 3} más` : list.length > 1 ? `${list.slice(0, -1).join(", ")} y ${list.at(-1)}` : (list[0] ?? ""))
const sum = (list: number[]) => list.reduce((s, n) => s + n, 0)

/** Últimos 7 días completos contra el promedio semanal de las 4 semanas anteriores. */
export function salesDropAlert(week: number, previousWeeks: number, previousCount: number, currency: string): RadarAlert | null {
  const average = Math.round(previousWeeks / 4)
  const change = percentChange(week, average)
  // Sin ninguna venta en la semana lo más probable es que no las hayan anotado: de eso ya avisa "Días sin ventas".
  if (week <= 0 || previousCount < MIN_PREVIOUS_SALES || change === null || change > -SALES_DROP) return null
  return {
    id: "ventas-bajan",
    kind: "ventas",
    level: change <= -0.4 ? "urgente" : "atento",
    title: `Tus ventas bajaron ${formatPercent(-change, 0)} esta semana`,
    detail: `En los últimos 7 días vendiste ${formatMoney(week, currency)}. Lo normal en tu negocio son unos ${formatMoney(average, currency)}. Revisa qué productos dejaron de salir o arma una promoción.`,
    amount: average - week,
    href: "/dashboard/reportes",
    action: "Ver qué cambió",
  }
}

export type StockItem = { name: string; stock: number; minStock: number; sold30: number; price: number; saleUnit?: string }

/** Solo avisa de lo que se vende: agotado con ventas recientes, o que no alcanza para la semana. */
export function stockAlerts(items: StockItem[], currency: string): RadarAlert[] {
  const selling = items.filter((i) => i.sold30 > 0)
  const weekly = (i: StockItem) => Math.round((i.sold30 / 30) * 7 * i.price)
  const out = selling.filter((i) => i.stock <= 0).sort((a, b) => weekly(b) - weekly(a))
  const low = selling
    .filter((i) => i.stock > 0 && (i.stock / (i.sold30 / 30) < STOCK_DAYS || i.stock <= i.minStock))
    .map((i) => ({ ...i, left: Math.max(1, Math.floor(i.stock / (i.sold30 / 30))) }))
    .sort((a, b) => a.left - b.left || weekly(b) - weekly(a))
  const alerts: RadarAlert[] = []
  if (out.length)
    alerts.push({
      id: "agotados",
      kind: "stock",
      level: "urgente",
      title: out.length === 1 ? `Se agotó ${out[0].name}, y se vende` : `Se agotaron ${out.length} productos que se venden`,
      detail: `${out.length > 1 ? `${names(out.map((i) => i.name))}. ` : ""}Al ritmo del último mes, son unos ${formatMoney(sum(out.map(weekly)), currency)} en ventas por semana que puedes perder.`,
      amount: sum(out.map(weekly)),
      href: "/dashboard/inventario?filtro=low",
      action: "Reponer",
    })
  if (low.length)
    alerts.push({
      id: "por-agotarse",
      kind: "stock",
      level: "atento",
      title: low.length === 1 ? `${low[0].name} alcanza para ${days(low[0].left)}` : `${low.length} productos están por agotarse`,
      detail:
        low.length === 1
          ? `Te quedan ${formatQuantity(low[0].stock, low[0].saleUnit)} y vendes ${formatQuantity(Math.round(low[0].sold30), low[0].saleUnit)} al mes. Pídelo antes de quedarte sin stock.`
          : `${names(low.map((i) => `${i.name} (${days(i.left)})`))}, según lo que vendiste el último mes.`,
      amount: sum(low.map(weekly)),
      href: "/dashboard/inventario?filtro=low",
      action: "Ver inventario",
    })
  return alerts
}

/** Con stock para más de estos días al ritmo actual, hay dinero detenido en ese producto. */
export const EXCESS_DAYS = 120

export type IdleItem = { name: string; stock: number; sold30: number; cost: number; /** Días desde que se agregó a la app. */ age: number }

/** Dinero detenido en stock: lo que no se vendió en 30 días y lo que alcanza para demasiado tiempo. */
export function idleStockAlerts(items: IdleItem[], currency: string): RadarAlert[] {
  const stocked = items.filter((i) => i.stock > 0 && i.cost > 0 && i.age >= 30)
  const alerts: RadarAlert[] = []
  const push = (id: string, list: { name: string; value: number }[], title: (one: string | null, n: number) => string, advice: string) => {
    if (!list.length) return
    const sorted = [...list].sort((a, b) => b.value - a.value)
    const total = Math.round(sum(sorted.map((i) => i.value)))
    alerts.push({
      id,
      kind: "parado",
      level: "atento",
      title: title(sorted.length === 1 ? sorted[0].name : null, sorted.length),
      detail: `${sorted.length > 1 ? `${names(sorted.map((i) => i.name))}. ` : ""}Son ${formatMoney(total, currency)} a costo que podrían estar en tu caja. ${advice}`,
      amount: total,
      href: "/dashboard/inventario",
      action: "Ver inventario",
    })
  }
  push(
    "sin-movimiento",
    stocked.filter((i) => i.sold30 <= 0).map((i) => ({ name: i.name, value: i.stock * i.cost })),
    (one, n) => (one ? `${one} no se vende hace un mes` : `${n} productos no se venden hace un mes`),
    "Prueba con una oferta o un combo, y no los repongas por ahora.",
  )
  push(
    "exceso-stock",
    stocked
      .filter((i) => i.sold30 > 0 && i.stock / (i.sold30 / 30) > EXCESS_DAYS)
      .map((i) => ({ name: i.name, value: (i.stock - i.sold30 * (EXCESS_DAYS / 30)) * i.cost })),
    (one, n) => (one ? `Tienes ${one} para más de ${EXCESS_DAYS} días` : `Tienes ${n} productos con stock para más de ${EXCESS_DAYS} días`),
    "Ese es el exceso: pide menos la próxima vez.",
  )
  return alerts
}

/** Lo que vence en 7 días contra lo que se cobró en los últimos 7: si no alcanza, conviene saberlo antes. */
export function cashRiskAlert(due: number, collected: number, currency: string, onHand: number | null = null): RadarAlert | null {
  // Con la plata declarada en Balance se sabe si de verdad falta; sin ella, solo se compara con lo cobrado.
  const short = due - collected - Math.max(0, onHand ?? 0)
  if (due <= 0 || short <= 0) return null
  return {
    id: "caja-corta",
    kind: "pagos",
    level: "urgente",
    title: `Esta semana tienes que pagar ${formatMoney(due, currency)}`,
    detail: `En los últimos 7 días cobraste ${formatMoney(collected, currency)}: con una semana igual te faltarían ${formatMoney(short, currency)}, ${onHand === null ? "sin contar lo que ya tienes guardado" : `contando los ${formatMoney(Math.max(0, onHand), currency)} que tienes en caja y banco`}. Cobra lo que te deben o pide más plazo.`,
    amount: short,
    href: "/dashboard/flujo-caja",
    action: "Ver flujo de caja",
  }
}

/** Pagos a proveedores atrasados, o que vencen en los próximos 3 días. */
export function payableAlerts(overdue: { name: string; amount: number; days: number }[], soon: { name: string; amount: number }[], currency: string): RadarAlert[] {
  const alerts: RadarAlert[] = []
  if (overdue.length) {
    const total = sum(overdue.map((p) => p.amount))
    alerts.push({
      id: "pagos-atrasados",
      kind: "pagos",
      level: "urgente",
      title: overdue.length === 1 ? `Debes ${formatMoney(total, currency)} a ${overdue[0].name}` : `Tienes ${overdue.length} pagos atrasados por ${formatMoney(total, currency)}`,
      detail: overdue.length === 1 ? `El pago venció hace ${days(overdue[0].days)}.` : `${names(overdue.map((p) => p.name))}. El más antiguo venció hace ${days(Math.max(...overdue.map((p) => p.days)))}.`,
      amount: total,
      href: "/dashboard/proveedores#pagos",
      action: "Ver pagos",
    })
  }
  if (soon.length) {
    const total = sum(soon.map((p) => p.amount))
    alerts.push({
      id: "pagos-por-vencer",
      kind: "pagos",
      level: "atento",
      title: `En los próximos 3 días vence${soon.length === 1 ? "" : "n"} ${formatMoney(total, currency)} a proveedores`,
      detail: `${names(soon.map((p) => p.name))}. Aparta la plata antes de gastarla en otra cosa.`,
      amount: total,
      href: "/dashboard/proveedores#pagos",
      action: "Ver pagos",
    })
  }
  return alerts
}

/** Gastos fijos que ya tocaron y esperan que alguien confirme el monto. */
export function fixedPendingAlert(items: { name: string; amount: number }[], currency: string): RadarAlert | null {
  if (!items.length) return null
  const total = sum(items.map((i) => i.amount))
  return {
    id: "fijos-por-confirmar",
    kind: "pagos",
    level: "atento",
    title: items.length === 1 ? `Falta confirmar un gasto fijo: ${items[0].name}` : `Faltan ${items.length} gastos fijos por confirmar`,
    detail: `${items.length > 1 ? `${names(items.map((i) => i.name))}. ` : ""}Son unos ${formatMoney(total, currency)} que todavía no se restan de lo que te queda este mes.`,
    amount: total,
    href: "/dashboard/gastos",
    action: "Confirmar",
  }
}

/** Desde qué parte del presupuesto se avisa que queda poco. */
export const BUDGET_NEAR = 0.9

/** Categorías que pasaron su presupuesto del mes, o que están por llegar. */
export function budgetAlert(items: { name: string; spent: number; budget: number }[], daysLeft: number, currency: string): RadarAlert | null {
  const over = items.filter((i) => i.budget > 0 && i.spent > i.budget).sort((a, b) => b.spent - b.budget - (a.spent - a.budget))
  if (over.length) {
    const extra = sum(over.map((i) => i.spent - i.budget))
    const [first] = over
    return {
      id: "presupuesto-pasado",
      kind: "resultado",
      level: "atento",
      title: over.length === 1 ? `${first.name} pasó su presupuesto del mes` : `${over.length} categorías pasaron su presupuesto del mes`,
      detail: over.length === 1 ? `Llevas ${formatMoney(first.spent, currency)} de ${formatMoney(first.budget, currency)}: ${formatMoney(extra, currency)} de más.` : `${names(over.map((i) => i.name))}. En total, ${formatMoney(extra, currency)} de más.`,
      amount: extra,
      href: "/dashboard/gastos",
      action: "Ver gastos",
    }
  }
  // Un gasto fijo que justo cumple su presupuesto no es un problema: solo se avisa si queda algo por gastar.
  const near = items.filter((i) => i.budget > 0 && i.spent < i.budget && i.spent >= i.budget * BUDGET_NEAR)
  if (!near.length || daysLeft < 5) return null
  return {
    id: "presupuesto-justo",
    kind: "resultado",
    level: "atento",
    title: near.length === 1 ? `Queda poco presupuesto en ${near[0].name}` : `Queda poco presupuesto en ${near.length} categorías`,
    detail: `${near.length === 1 ? `Te quedan ${formatMoney(near[0].budget - near[0].spent, currency)}` : names(near.map((i) => i.name))} y faltan ${days(daysLeft)} para terminar el mes.`,
    amount: sum(near.map((i) => i.budget - i.spent)),
    href: "/dashboard/gastos",
    action: "Ver gastos",
  }
}

export function debtAlert(debtors: { name: string; overdue: number; days: number }[], limitDays: number, currency: string): RadarAlert | null {
  if (!debtors.length) return null
  const total = sum(debtors.map((d) => d.overdue))
  return {
    id: "fiado-vencido",
    kind: "fiado",
    level: debtors.some((d) => d.days >= limitDays * 2) ? "urgente" : "atento",
    title: debtors.length === 1 ? `${debtors[0].name} te debe ${formatMoney(total, currency)} fuera de plazo` : `${debtors.length} clientes te deben ${formatMoney(total, currency)} fuera de plazo`,
    detail: debtors.length === 1 ? `Debe hace ${days(debtors[0].days)} y tu plazo es de ${days(limitDays)}.` : `${names(debtors.map((d) => d.name))}. Se pasaron de tu plazo de ${days(limitDays)}.`,
    amount: total,
    href: "/dashboard/clientes?segmento=deben",
    action: "Cobrar por WhatsApp",
  }
}

export type PricedProduct = { name: string; price: number; cost: number; sold30: number }

/** Productos que se venden bajo el costo o con muy poco margen, con el precio que dejaría un 30 %. */
export function marginAlerts(products: PricedProduct[], currency: string): RadarAlert[] {
  const sold = products.filter((p) => p.sold30 > 0 && p.price > 0 && p.cost > 0)
  const margin = (p: PricedProduct) => (p.price - p.cost) / p.price
  const suggestion = (p: PricedProduct) => `${p.name}: lo vendes a ${formatMoney(p.price, currency)} y te cuesta ${formatMoney(p.cost, currency)}. Para ganar un 30 %, véndelo a ${formatMoney(Math.ceil(priceForMargin(p.cost, TARGET_MARGIN) ?? p.price), currency)}.`
  const losing = sold.filter((p) => p.price <= p.cost).sort((a, b) => (b.cost - b.price) * b.sold30 - (a.cost - a.price) * a.sold30)
  const low = sold.filter((p) => p.price > p.cost && margin(p) < LOW_MARGIN).sort((a, b) => b.price * b.sold30 - a.price * a.sold30)
  const alerts: RadarAlert[] = []
  if (losing.length)
    alerts.push({
      id: "bajo-costo",
      kind: "margen",
      level: "urgente",
      title: losing.length === 1 ? `Vendes ${losing[0].name} sin ganar` : `Vendes ${losing.length} productos sin ganar`,
      detail: suggestion(losing[0]),
      amount: Math.round(sum(losing.map((p) => (p.cost - p.price) * p.sold30))),
      href: "/dashboard/productos",
      action: "Corregir precios",
    })
  if (low.length)
    alerts.push({
      id: "margen-bajo",
      kind: "margen",
      level: "atento",
      title: low.length === 1 ? `${low[0].name} te deja solo ${formatPercent(margin(low[0]), 0)}` : `${low.length} productos te dejan menos de ${formatPercent(LOW_MARGIN, 0)}`,
      detail: suggestion(low[0]),
      amount: Math.round(sum(low.map((p) => (Math.ceil(priceForMargin(p.cost, TARGET_MARGIN) ?? p.price) - p.price) * p.sold30))),
      href: "/dashboard/productos",
      action: "Revisar precios",
    })
  return alerts
}

/**
 * El mes va camino a cerrar en pérdida. Con la utilidad estimada (sin IVA y con el costo de lo vendido) manda esa cifra;
 * sin costos anotados solo se puede comparar lo que se vende con lo que se gasta.
 */
export function lossAlert(projectedSales: number, projectedExpenses: number, currency: string, profit: number | null = null): RadarAlert | null {
  if (profit !== null) {
    if (profit >= 0) return null
    return {
      id: "mes-en-perdida",
      kind: "resultado",
      level: "urgente",
      title: `Este mes podrías perder ${formatMoney(-profit, currency)}`,
      detail: `Al ritmo actual venderías ${formatMoney(projectedSales, currency)}, y con tu margen no alcanza para cubrir los gastos del mes. Mira qué gasto puedes bajar o qué precio subir.`,
      amount: -profit,
      href: "/dashboard/resultados",
      action: "Ver resultados",
    }
  }
  const loss = projectedExpenses - projectedSales
  if (projectedExpenses <= 0 || loss <= 0) return null
  return {
    id: "mes-en-perdida",
    kind: "resultado",
    level: "urgente",
    title: `Este mes podrías gastar ${formatMoney(loss, currency)} más de lo que vendes`,
    detail: `Al ritmo actual venderías ${formatMoney(projectedSales, currency)} y gastarías ${formatMoney(projectedExpenses, currency)}. Mira qué gasto puedes mover o bajar.`,
    amount: loss,
    href: "/dashboard/gastos",
    action: "Revisar gastos",
  }
}

export function expiryAlert(items: { name: string; days: number; value: number }[], currency: string): RadarAlert | null {
  if (!items.length) return null
  const value = sum(items.map((i) => i.value))
  const when = (d: number) => (d < 0 ? "vencido" : d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`)
  return {
    id: "por-vencer",
    kind: "vence",
    level: items.some((i) => i.days <= 1) ? "urgente" : "atento",
    title: items.length === 1 ? `${items[0].name} vence ${when(items[0].days).replace("vencido", "ya")}`.replace("vence ya", "ya venció") : `${items.length} productos vencidos o por vencer`,
    detail: `${items.length > 1 ? `${names(items.map((i) => `${i.name} (${when(i.days)})`))}. ` : ""}${value > 0 ? `Son ${formatMoney(value, currency)} a costo. ` : ""}Rebájalos para venderlos a tiempo y retira lo vencido.`,
    amount: value,
    href: "/dashboard/inventario",
    action: "Ver inventario",
  }
}

/** La plata no alcanza en alguna de las próximas 4 semanas (solo si se sabe cuánta hay hoy). */
export function cashShortAlert(short: { week: number; day: string; missing: number } | null, overdue: number, currency: string): RadarAlert | null {
  if (!short) return null
  return {
    id: "caja-semanas",
    kind: "pagos",
    level: short.week < 2 ? "urgente" : "atento",
    title: `En la semana del ${short.day} te empezaría a faltar plata`,
    detail: `Con lo que tienes y lo que sueles cobrar, llegarían a faltarte ${formatMoney(short.missing, currency)}. ${overdue >= short.missing ? "Lo cubres si cobras el fiado atrasado." : overdue > 0 ? `Cobra los ${formatMoney(overdue, currency)} de fiado atrasado y pide más plazo para el resto.` : "Pide más plazo o deja para después las compras que puedan esperar."}`,
    amount: short.missing,
    href: "/dashboard/flujo-caja",
    action: "Ver flujo de caja",
  }
}

/** Lo que toca la caja: pagos por hacer y plata por cobrar. */
const LIQUIDITY = new Set<RadarAlert["kind"]>(["pagos", "fiado"])

/** Lo urgente primero; dentro de cada nivel, lo que toca la caja (pagos y fiado) y después donde hay más plata en juego. */
export function sortAlerts(alerts: (RadarAlert | null)[]) {
  return alerts.filter((a): a is RadarAlert => a !== null).sort((a, b) => Number(b.level === "urgente") - Number(a.level === "urgente") || Number(LIQUIDITY.has(b.kind)) - Number(LIQUIDITY.has(a.kind)) || b.amount - a.amount)
}
