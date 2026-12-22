import type { Metadata } from "next"
import Link from "next/link"
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Boxes, CalendarClock, ClipboardCheck, PackageX, Shapes, Snail, Trash2, TrendingUp } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyState } from "@/components/app/empty-state"
import { Explainer } from "@/components/app/explainer"
import { PageHeader } from "@/components/app/page-header"
import { ProGate, ProUpsell } from "@/components/app/pro-gate"
import { StatCard } from "@/components/app/stat-card"
import { LotsDialog } from "@/components/inventory/lots-dialog"
import { MovementDialog } from "@/components/inventory/movement-dialog"
import { ScanStockDialog } from "@/components/inventory/scan-stock-dialog"
import { ProductLookup, type LookupProduct } from "@/components/inventory/product-lookup"
import { UndoTransformButton, TransformDialog } from "@/components/inventory/transform-dialog"
import { OrderDialog } from "@/components/contacts/purchase-orders"
import { formatQuantity } from "@/lib/units"
import { formatMoney, formatNumber, formatPercent } from "@/lib/currency"
import { formatDate, formatDateTime, toDateKey } from "@/lib/dates"
import { MaterialsCard } from "@/components/inventory/materials-card"
import { db } from "@/lib/db"
import { daysUntil } from "@/lib/vat"
import { canUseFeature } from "@/lib/plans"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { getInventory, type StockState } from "@/server/queries/inventory"
import { requireBusiness } from "@/server/session"

export const metadata: Metadata = { title: "Inventario" }

const FILTERS: { value: "todos" | StockState; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "low", label: "Stock bajo" },
  { value: "out", label: "Agotados" },
  { value: "ok", label: "Con stock" },
]

const MOVEMENT = {
  IN: { label: "Entrada", icon: ArrowDownToLine },
  OUT: { label: "Salida", icon: ArrowUpFromLine },
  ADJUSTMENT: { label: "Ajuste", icon: ClipboardCheck },
  WASTE: { label: "Merma", icon: Trash2 },
} as const

function StateBadge({ state }: { state: StockState }) {
  if (state === "out")
    return (
      <Badge variant="destructive" className="gap-1">
        <PackageX className="size-3" />
        Agotado
      </Badge>
    )
  if (state === "low")
    return (
      <Badge className="gap-1 border-warning/40 bg-warning/15 text-foreground">
        <AlertTriangle className="size-3 text-warning" />
        Bajo
      </Badge>
    )
  return <Badge variant="secondary">OK</Badge>
}

export default async function InventoryPage({ searchParams }: PageProps<"/dashboard/inventario">) {
  const ctx = await requireBusiness()
  if (!canUseFeature(ctx.business.plan, "inventory")) {
    return <ProGate title="Inventario" description="Controla tu stock, recibe alertas y registra movimientos." />
  }
  const params = await searchParams
  const filter = FILTERS.some((f) => f.value === params.filtro) ? (params.filtro as (typeof FILTERS)[number]["value"]) : "todos"
  const [inv, materials, transformations, supplierNames] = await Promise.all([
    getInventory(ctx.businessId, ctx.timezone),
    // Materiales de las recetas: también son stock del negocio (los que vencen antes, primero).
    db.recipeMaterial.findMany({
      where: { businessId: ctx.businessId },
      select: { id: true, name: true, unit: true, packQty: true, packPrice: true, stock: true, expiresAt: true },
      orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    }),
    db.transformation.findMany({ where: { businessId: ctx.businessId, undoneAt: null }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, sourceName: true, unit: true, quantity: true, waste: true, outputs: true, note: true, createdAt: true } }),
    db.supplier.findMany({ where: { businessId: ctx.businessId }, select: { name: true }, orderBy: { name: "asc" } }).then((l) => l.map((x) => x.name)),
  ])
  const money = (n: number) => formatMoney(n, ctx.currency)
  const materialsCard = materials.length ? (
    <MaterialsCard
      today={toDateKey(new Date(), ctx.timezone)}
      money={money}
      showCosts={can(ctx.role, "finances:view")}
      canEdit={can(ctx.role, "products:manage")}
      materials={materials.map((m) => ({
        id: m.id,
        name: m.name,
        unit: m.unit,
        stock: m.stock,
        value: m.stock && m.packQty > 0 ? (m.stock * m.packPrice) / m.packQty : 0,
        expiresAt: m.expiresAt ? toDateKey(m.expiresAt, ctx.timezone) : null,
      }))}
    />
  ) : null
  const canManage = can(ctx.role, "inventory:manage")
  // Los empleados manejan el stock, pero no ven cuánto costó.
  const showCosts = can(ctx.role, "finances:view")
  const items = filter === "todos" ? inv.items : inv.items.filter((i) => i.state === filter)
  const wasteOn = canUseFeature(ctx.business.plan, "waste")
  const canOrder = can(ctx.role, "suppliers:manage") && canUseFeature(ctx.business.plan, "suppliers")
  const toOrder = inv.restock.filter((p) => p.suggested > 0).slice(0, 100).map((p) => ({ productId: p.id, description: p.name, quantity: p.suggested, unitCost: p.cost }))
  const pickable = inv.pickable.map((p) => ({ ...p, cost: showCosts ? p.cost : null }))
  const now = new Date()
  const optionById = new Map(inv.productOptions.map((p) => [p.id, p]))
  const lookup: LookupProduct[] = inv.lookup.map((p) => ({
    ...p,
    cost: showCosts ? p.cost : null,
    expires: p.expiresAt
      ? { label: formatDate(p.expiresAt, ctx.timezone, { day: "numeric", month: "long" }), days: daysUntil(p.expiresAt, now, ctx.timezone) }
      : null,
  }))

  const priceById = new Map(inv.lookup.map((p) => [p.id, p.price]))
  const scanProducts = inv.productOptions.map((p) => ({ id: p.id, name: p.name, codes: p.codes, price: priceById.get(p.id) ?? 0, stock: p.stock, trackStock: p.trackStock, saleUnit: p.saleUnit }))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventario"
        description="Cuánto tienes de cada producto, qué se está acabando y qué no se mueve."
        actions={
          inv.productOptions.length ? (
            <>
              {lookup.some((p) => p.codes.length) ? (
                <ProductLookup products={lookup} currency={ctx.currency} movementProducts={canManage ? inv.productOptions : undefined} allowWaste={wasteOn} />
              ) : null}
              {canManage && wasteOn && inv.pickable.length > 1 ? <TransformDialog products={pickable} currency={ctx.currency} canCost={showCosts} /> : null}
              {canManage ? <ScanStockDialog products={scanProducts} currency={ctx.currency} /> : null}
              {canManage ? <MovementDialog products={inv.productOptions} allowWaste={wasteOn} /> : null}
            </>
          ) : null
        }
      />

      {inv.productOptions.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Aún no tienes productos"
          description="Crea tus productos con su stock y aquí verás cuánto te queda de cada uno."
          action={
            <Link href="/dashboard/productos" className="text-sm font-medium text-primary hover:underline">
              Ir a Productos
            </Link>
          }
        />
      ) : (
        <>
          <div className={cn("grid gap-3 sm:grid-cols-2", showCosts ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
            {showCosts ? (
              <StatCard compactOnMobile label="Valor del inventario" value={money(inv.value)} icon={Boxes} tone="sales"
                hint={`Lo que pagaste por tu stock. A precio de venta son ${money(inv.valueAtPrice)}.`} />
            ) : null}
            <StatCard compactOnMobile label="Productos con stock" value={formatNumber(inv.items.filter((i) => i.stock > 0).length)} icon={TrendingUp}
              hint={`De ${inv.items.length} con control de stock.`} />
            <StatCard compactOnMobile label="Stock bajo" value={formatNumber(inv.low.length)} icon={AlertTriangle}
              tone={inv.low.length ? "expenses" : "default"} hint="Queda menos que tu mínimo." />
            <StatCard compactOnMobile label="Agotados" value={formatNumber(inv.out.length)} icon={PackageX}
              tone={inv.out.length ? "loss" : "default"} hint="Productos sin stock." />
          </div>

          {/* Lo que vence se ve en todos los planes; registrar merma es Pro. */}
          <Card className={inv.expiring.some((p) => daysUntil(p.expiresAt, new Date(), ctx.timezone) < 0) ? "border-danger/40" : undefined}>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="size-4 text-warning" />
                    {wasteOn ? "Merma y vencidos" : "Por vencer"}
                  </CardTitle>
                  <CardDescription>
                    {!wasteOn
                      ? "Productos que vencen en los próximos 7 días. Te avisamos al celular y por correo."
                      : inv.waste.units
                      ? `Este mes perdiste ${formatNumber(inv.waste.units)} ${inv.waste.units === 1 ? "unidad" : "unidades"}${showCosts ? ` (${money(inv.waste.cost)} a costo)` : ""}.`
                      : "Este mes no has registrado merma."}
                  </CardDescription>
                </div>
                {wasteOn && canManage ? <MovementDialog products={inv.productOptions} defaultType="WASTE" compact label="Registrar merma" /> : null}
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  {wasteOn ? <p className="text-sm font-medium">Por vencer (7 días)</p> : null}
                  {inv.expiring.length ? (
                    <ul className="space-y-1.5">
                      {inv.expiring.slice(0, 8).map((p) => {
                        const days = daysUntil(p.expiresAt, new Date(), ctx.timezone)
                        return (
                          <li key={p.lotId ?? p.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                            <span className="min-w-0 truncate">
                              {p.name}
                              <span className="text-xs text-muted-foreground"> · {formatQuantity(p.stock, p.saleUnit)} · {formatDate(p.expiresAt, ctx.timezone, { day: "numeric", month: "short" })}{p.code ? ` · lote ${p.code}` : ""}</span>
                            </span>
                            {days < 0 ? (
                              <Badge variant="destructive">Vencido</Badge>
                            ) : days === 0 ? (
                              <Badge variant="destructive">Vence hoy</Badge>
                            ) : (
                              <Badge className="border-warning/40 bg-warning/15 text-foreground">{days === 1 ? "Mañana" : `En ${days} días`}</Badge>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nada por vencer. Anota la fecha al registrar una entrada, al recibir un pedido o en “Fechas”, junto a cada producto.</p>
                  )}
                </div>
                {wasteOn ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Merma del mes por motivo</p>
                  {inv.waste.byReason.length ? (
                    <ul className="space-y-1.5">
                      {inv.waste.byReason.map((r) => (
                        <li key={r.reason} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                          <span>{r.reason}</span>
                          <span className="tabular text-muted-foreground">
                            {formatNumber(r.units)} u.{showCosts ? ` · ${money(r.cost)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Cuando algo se venza o se dañe, regístralo como merma para saber cuánto dinero se pierde.</p>
                  )}
                </div>
                ) : (
                  <ProUpsell title="Merma (Pro)" text="Registra lo que se vence, se daña o se pierde y mira cuánto dinero pierdes al mes." />
                )}
              </CardContent>
            </Card>

          {inv.restock.length ? (
            <Card id="reponer" className="scroll-mt-20 border-warning/40">
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="size-4 text-warning" />
                    Por reponer
                  </CardTitle>
                  <CardDescription>La cantidad sugerida cubre dos semanas de ventas más tu stock mínimo, y descuenta lo que ya viene en camino.</CardDescription>
                </div>
                {canOrder && toOrder.length ? <OrderDialog products={inv.pickable} suppliers={supplierNames} currency={ctx.currency} initial={toOrder} label="Armar pedido con esto" /> : null}
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {inv.restock.slice(0, 10).map((p) => (
                    <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
                      <span className="min-w-0 flex-1 basis-52">
                        <span className="font-medium">{p.name}</span>
                        <span className={cn("block text-xs", p.state === "out" ? "text-danger" : "text-muted-foreground")}>
                          {p.state === "out" ? "Agotado" : `Quedan ${formatQuantity(p.stock, p.saleUnit)}`}
                          {p.state !== "out" && p.daysLeft !== null ? `, alcanza para ${p.daysLeft} ${p.daysLeft === 1 ? "día" : "días"}` : ""}
                          {p.ordered ? `. Vienen ${formatQuantity(p.ordered, p.saleUnit)}` : ""}
                        </span>
                      </span>
                      <span className={p.suggested ? "tabular font-semibold" : "text-xs text-muted-foreground"}>
                        {p.suggested ? `Pide ${formatQuantity(p.suggested, p.saleUnit)}` : p.ordered ? "Ya está pedido" : "Sin ventas este mes"}
                      </span>
                    </li>
                  ))}
                </ul>
                {inv.restock.length > 10 ? <p className="mt-2 text-xs text-muted-foreground">Y {inv.restock.length - 10} productos más.</p> : null}
              </CardContent>
            </Card>
          ) : null}

          {transformations.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shapes className="size-4 text-primary" />
                  Últimas transformaciones
                </CardTitle>
                <CardDescription>Cuánto aprovechaste de lo que usaste, y cuánto fue merma.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {transformations.map((t) => {
                    const outputs = t.outputs as { name: string; unit: string; quantity: number }[]
                    return (
                      <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1 basis-60">
                          <p className="font-medium">
                            {formatQuantity(t.quantity, t.unit)} de {t.sourceName}
                          </p>
                          <p className="text-xs text-pretty text-muted-foreground">
                            {formatDate(t.createdAt, ctx.timezone)}: {outputs.map((o) => `${formatQuantity(o.quantity, o.unit)} de ${o.name}`).join(", ")}
                            {t.note ? `. ${t.note}` : ""}
                          </p>
                        </div>
                        <span className="tabular text-right">
                          Aprovechaste {formatPercent((t.quantity - t.waste) / t.quantity, 0)}
                          <span className="block text-xs text-muted-foreground">{t.waste ? `Merma: ${formatQuantity(t.waste, t.unit)}` : "Sin merma"}</span>
                        </span>
                        {can(ctx.role, "products:manage") ? <UndoTransformButton id={t.id} name={t.sourceName} /> : null}
                      </li>
                    )
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <section className="min-w-0 space-y-4">
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {FILTERS.map((f) => (
                  <Link
                    key={f.value}
                    href={f.value === "todos" ? "/dashboard/inventario" : `/dashboard/inventario?filtro=${f.value}`}
                    scroll={false}
                    className={cn(
                      "shrink-0 rounded-full border px-3 py-1 text-sm",
                      filter === f.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                    )}
                  >
                    {f.label}
                  </Link>
                ))}
              </div>

              {items.length === 0 ? (
                <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  {inv.items.length === 0
                    ? "Ninguno de tus productos tiene control de stock. Actívalo al editar un producto o registra una entrada."
                    : "No hay productos en este filtro."}
                </p>
              ) : (
                <ul className="grid grid-cols-1 gap-2">
                  {items.map((p) => (
                    <li key={p.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium leading-snug sm:truncate">{p.name}</p>
                          <p className="text-xs text-muted-foreground">
                            Mínimo {formatQuantity(p.minStock, p.saleUnit)} · salieron {formatQuantity(p.sold30, p.saleUnit)} en 30 días
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={cn("tabular text-lg font-semibold", p.state === "out" && "text-danger")}>
                            {formatQuantity(p.stock, p.saleUnit)}
                          </p>
                          {showCosts ? (
                            <p className="text-xs text-muted-foreground">{money(Math.max(0, p.stock) * p.cost)}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        {canManage && !p._count.comboItems ? <LotsDialog product={{ ...p, lots: optionById.get(p.id)?.lots }} singleDate={p.expiresAt ? toDateKey(p.expiresAt, ctx.timezone) : null} today={toDateKey(now, ctx.timezone)} allowWaste={wasteOn} /> : null}
                        <StateBadge state={p.state} />
                        {canManage ? <MovementDialog products={inv.productOptions} defaultProductId={p.id} compact allowWaste={wasteOn} /> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {inv.untrackedCount ? (
                <p className="text-xs text-muted-foreground">
                  {inv.untrackedCount} producto(s) sin control de stock (por ejemplo, servicios) no aparecen aquí.
                </p>
              ) : null}
            </section>

            <aside className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Más vendidos</CardTitle>
                  <CardDescription>Lo que vendiste en los últimos 30 días.</CardDescription>
                </CardHeader>
                <CardContent>
                  {inv.topSellers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aún no hay ventas con productos.</p>
                  ) : (
                    <ol className="space-y-2.5">
                      {inv.topSellers.map((p, i) => (
                        <li key={p.id} className="flex items-center gap-3 text-sm">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {i + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{p.name}</span>
                          <span className="tabular font-medium">{formatQuantity(p.qty, p.saleUnit)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Snail className="size-4 text-muted-foreground" />
                    Sin movimiento
                  </CardTitle>
                  <CardDescription>Productos con stock que no se vendieron en 30 días.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {inv.idle.length === 0 ? (
                    <p className="text-sm text-muted-foreground">¡Bien! Todo tu stock se está moviendo.</p>
                  ) : (
                    <>
                      <ul className="space-y-2">
                        {inv.idle.slice(0, 5).map((p) => (
                          <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate">{p.name}</span>
                            {showCosts ? (
                              <span className="tabular shrink-0 text-muted-foreground">{money(p.value)}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                      {showCosts ? (
                        <Explainer title="Dinero inmovilizado">
                          Tienes {money(inv.idleValue)} en productos que no se están vendiendo. Considera una oferta para
                          convertirlos en dinero.
                        </Explainer>
                      ) : null}
                    </>
                  )}
                </CardContent>
              </Card>
            </aside>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Últimos movimientos</CardTitle>
              <CardDescription>Entradas, salidas, ajustes y ventas que cambiaron tu stock.</CardDescription>
            </CardHeader>
            <CardContent>
              {inv.movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no hay movimientos.</p>
              ) : (
                <ul className="divide-y">
                  {inv.movements.map((m) => {
                    const meta = MOVEMENT[m.type]
                    return (
                      <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
                        <meta.icon className="size-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate">
                            <span className="font-medium">{m.product.name}</span> · {m.reason ?? meta.label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(m.createdAt, ctx.timezone)}
                            {m.createdBy ? ` · ${m.createdBy.name}` : ""}
                          </p>
                        </div>
                        <span className={cn("tabular font-semibold", m.quantity > 0 ? "text-success" : "text-danger")}>
                          {m.quantity > 0 ? "+" : ""}
                          {formatQuantity(m.quantity, m.product.saleUnit)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {materialsCard}
    </div>
  )
}
