import { formatQuantity, saleUnitOf } from "@/lib/units"
import type { Metadata } from "next"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { codeKey, productCodes } from "@/lib/barcodes"
import { LOW_MARGIN } from "@/lib/radar"
import { ProductScan } from "@/components/products/product-scan"
import { availableStock } from "@/lib/combos"
import { formatDate, toDateKey } from "@/lib/dates"
import { AlertTriangle, Barcode, Boxes, FileUp, ListChecks, Package, PackageX, Scissors, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmDelete } from "@/components/app/confirm-delete"
import { EmptyState } from "@/components/app/empty-state"
import { Explainer } from "@/components/app/explainer"
import { PageHeader } from "@/components/app/page-header"
import { StatCard, STAT_GROUP } from "@/components/app/stat-card"
import { ActiveSwitch } from "@/components/products/active-switch"
import { ProductDialog } from "@/components/products/product-dialog"
import { ProductPhoto } from "@/components/products/product-photo"
import { photosConfigured } from "@/server/product-photos"
import type { ProductExtras, ProductFormValues } from "@/components/products/product-form"
import { marginRatio } from "@/lib/calculations"
import { formatMoney, formatNumber, formatPercent, referenceAmount } from "@/lib/currency"
import { db } from "@/lib/db"
import { productLimit } from "@/lib/plans"
import { can } from "@/lib/roles"
import { deleteProduct } from "@/server/actions/products"
import { readAddons } from "@/lib/addons"
import { requireBusiness, requirePermission } from "@/server/session"

export const metadata: Metadata = { title: "Productos" }

type StockState = "ok" | "low" | "out" | "untracked"

function stockState(p: { trackStock: boolean; stock: number; minStock: number }): StockState {
  if (!p.trackStock) return "untracked"
  if (p.stock <= 0) return "out"
  if (p.stock <= p.minStock) return "low"
  return "ok"
}

function StockBadge({ state, stock, unit }: { state: StockState; stock: number; unit?: string }) {
  if (state === "untracked") return <span className="text-xs text-muted-foreground">Sin control</span>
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
        {unit && unit !== "u" ? formatQuantity(stock, unit) : formatNumber(stock)} · bajo
      </Badge>
    )
  return <span className="tabular text-sm">{unit && unit !== "u" ? formatQuantity(stock, unit) : formatNumber(stock)}</span>
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

export default async function ProductsPage({ searchParams }: PageProps<"/dashboard/productos">) {
  const ctx = await requireBusiness()
  requirePermission(ctx, "products:manage")
  const [products, categories, changes] = await Promise.all([
    db.product.findMany({
      // Los servicios van aparte, en Servicios.
      where: { businessId: ctx.businessId, isService: false },
      include: { category: { select: { name: true } }, barcodes: { select: { code: true }, orderBy: { createdAt: "asc" } }, _count: { select: { lots: { where: { remaining: { gt: 0 } } } } },
        comboItems: { select: { productId: true, quantity: true, product: { select: { trackStock: true, stock: true } } } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    // Solo se sugieren las categorías que todavía tienen productos.
    db.category.findMany({ where: { businessId: ctx.businessId, products: { some: { isService: false } } }, select: { name: true }, orderBy: { name: "asc" } }),
    db.priceChange.findMany({ where: { businessId: ctx.businessId }, orderBy: { createdAt: "desc" }, take: 500 }),
  ])
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : ""
  const words = plain(q).split(/\s+/).filter(Boolean)
  // Un código leído con el lector calza exacto, aunque esté guardado como EAN-13 y se lea como UPC-A (o al revés).
  const wanted = q ? codeKey(q) : ""
  const lowMargin = (p: (typeof products)[number]) => p.cost > 0 && p.price > 0 && marginRatio(p.price, p.cost) < LOW_MARGIN
  const FILTERS = {
    reponer: { label: "Por reponer", test: (p: (typeof products)[number]) => p.active && p.trackStock && stockState(p) !== "ok" },
    margen: { label: `Margen bajo el ${formatPercent(LOW_MARGIN, 0)}`, test: lowMargin },
    "sin-codigo": { label: "Sin código", test: (p: (typeof products)[number]) => !productCodes(p).length },
    pausados: { label: "Pausados", test: (p: (typeof products)[number]) => !p.active },
  }
  type FilterKey = keyof typeof FILTERS
  const ver = typeof params.ver === "string" && params.ver in FILTERS ? (params.ver as FilterKey) : null
  const visible = products.filter((p) => {
    if (ver && !FILTERS[ver].test(p)) return false
    const text = plain([p.name, p.category?.name, ...productCodes(p)].join(" "))
    return words.every((w) => text.includes(w)) || productCodes(p).some((c) => codeKey(c) === wanted)
  })
  const filterLinks = (Object.keys(FILTERS) as FilterKey[]).map((k) => ({ key: k, label: FILTERS[k].label, count: products.filter(FILTERS[k].test).length })).filter((f) => f.count || f.key === ver)
  const filterHref = (k: FilterKey | null) => {
    const s = new URLSearchParams()
    if (q) s.set("q", q)
    if (k) s.set("ver", k)
    return `/dashboard/productos${s.size ? `?${s}` : ""}`
  }
  const money = (n: number) => formatMoney(n, ctx.currency)
  const canManage = can(ctx.role, "products:manage")
  const photos = canManage && photosConfigured()
  const categoryNames = categories.map((c) => c.name)
  const limit = productLimit(ctx.business.plan, ctx.business.extraProducts)
  const ref = referenceAmount(ctx.currency)

  const tracked = products.filter((p) => p.trackStock && p.active)
  const inventoryCost = tracked.reduce((s, p) => s + Math.max(0, p.stock) * p.cost, 0)
  const inventoryPrice = tracked.reduce((s, p) => s + Math.max(0, p.stock) * p.price, 0)
  const lowCount = tracked.filter((p) => stockState(p) === "low").length
  const outCount = tracked.filter((p) => stockState(p) === "out").length

  // Lo que se puede poner dentro de un combo: todo menos otros combos.
  const pickable = products
    .filter((p) => !p.comboItems.length)
    .map((p) => ({ id: p.id, name: p.name, codes: productCodes(p), stock: p.stock, saleUnit: p.saleUnit, cost: p.cost, price: p.price }))
  // Los agregados de otros productos, para copiarlos sin escribirlos de nuevo.
  const addonSources = products.flatMap((p) => (readAddons(p.addons).length ? [{ id: p.id, name: p.name, addons: readAddons(p.addons) }] : [])).slice(0, 60)
  const extrasOf = (p: (typeof products)[number]): ProductExtras => ({
    addons: readAddons(p.addons),
    addonSources,
    combo: p.comboItems.map((c) => ({ productId: c.productId, quantity: c.quantity })),
    variantName: p.variantGroup ? p.variantName : null,
    gallery: photos ? p.gallery : undefined,
    history: changes
      .filter((c) => c.productId === p.id)
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        text: [c.costBefore !== c.costAfter ? `Costo: de ${money(c.costBefore)} a ${money(c.costAfter)}` : null, c.priceBefore !== c.priceAfter ? `Precio: de ${money(c.priceBefore)} a ${money(c.priceAfter)}` : null].filter(Boolean).join(". "),
        when: `${formatDate(c.createdAt, ctx.timezone)}, ${(c.detail ?? c.source).toLowerCase()}`,
      })),
  })
  const kindOf = (p: (typeof products)[number]) => {
    if (!p.comboItems.length) return ""
    const left = availableStock(p)
    return left === null ? " · Combo" : ` · Combo, alcanza para ${left}`
  }

  const toForm = (p: (typeof products)[number]): ProductFormValues => ({
    name: p.name,
    codes: productCodes(p),
    categoryName: p.category?.name ?? "",
    description: p.description ?? "",
    uses: p.uses ?? "",
    benefits: p.benefits ?? "",
    cost: p.cost,
    price: p.price,
    wholesalePrice: p.wholesalePrice ?? 0,
    wholesaleMin: p.wholesaleMin ?? 0,
    saleUnit: saleUnitOf(p.saleUnit),
    stock: p.stock,
    minStock: p.minStock,
    trackStock: p.trackStock,
    active: p.active,
    expiresAt: p.expiresAt ? toDateKey(p.expiresAt, ctx.timezone) : "",
    hasLots: p._count.lots > 0,
  })

  return (
    <div className="space-y-6">
      {canManage ? (
        <ProductScan
          products={products.map((p) => ({ id: p.id, codes: productCodes(p), price: p.price, saleUnit: p.saleUnit }))}
          startCode={typeof params.nuevo === "string" ? params.nuevo.trim().slice(0, 120) || null : null}
          currency={ctx.currency}
          categories={categoryNames}
          pickable={pickable}
          extras={{ addonSources }}
        />
      ) : null}
      <PageHeader
        title="Productos"
        description="Tu catálogo con costos y precios. Te mostramos cuánto ganas con cada uno."
        actions={
          canManage ? (
            <>
              {/* Los servicios (cortes, consultas, clases…) van aparte: se agendan y se reservan. */}
              <Button variant="outline" size="lg" className="h-10 px-4" asChild>
                <Link href="/dashboard/servicios">
                  <Scissors />
                  Servicios
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="h-10 px-4" asChild>
                <Link href="/dashboard/productos/importar">
                  <FileUp />
                  Importar
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="h-10 px-4" asChild>
                <Link href="/dashboard/productos/etiquetas">
                  <Barcode />
                  Etiquetas
                </Link>
              </Button>
              <ProductDialog currency={ctx.currency} categories={categoryNames} products={pickable} extras={{ addonSources }} />
            </>
          ) : null
        }
      />

      <div className={`grid gap-3 sm:grid-cols-3 ${STAT_GROUP}`}>
        <StatCard
          compactOnMobile
          label="Productos"
          value={formatNumber(products.length)}
          icon={Package}
          hint={limit !== null ? `Tu plan permite hasta ${limit}.` : "Sin límite en tu plan."}
        />
        <StatCard
          compactOnMobile
          label="Valor del inventario"
          value={money(inventoryCost)}
          icon={Boxes}
          tone="sales"
          hint={`Lo que pagaste por el stock actual. Si lo vendes todo, entrarían ${money(inventoryPrice)}.`}
        />
        <StatCard
          compactOnMobile
          label="Por reponer"
          value={formatNumber(lowCount + outCount)}
          icon={AlertTriangle}
          tone={lowCount + outCount ? "expenses" : "default"}
          hint={`${outCount} ${outCount === 1 ? "agotado" : "agotados"} · ${lowCount} con stock bajo`}
        />
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Aún no tienes productos"
          description="Agrega lo que vendes con su costo y precio. Así sabrás cuánto ganas con cada uno y podrás registrar ventas más rápido."
          action={canManage ? <ProductDialog currency={ctx.currency} categories={categoryNames} products={pickable} extras={{ addonSources }} /> : null}
        />
      ) : (
        <>
          <div className="flex gap-2">
            <form className="relative flex-1" role="search">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input key={q} name="q" type="search" defaultValue={q} placeholder="Buscar por nombre, código o categoría" aria-label="Buscar productos" maxLength={100} className="h-10 pl-9" />
            </form>
            {canManage ? (
              <Button variant="outline" size="lg" className="h-10 px-4" asChild>
                <Link href="/dashboard/productos/editar">
                  <ListChecks />
                  Editar varios
                </Link>
              </Button>
            ) : null}
          </div>
          {filterLinks.length ? (
            <nav aria-label="Filtrar productos" className="-mt-2 flex gap-2 overflow-x-auto pb-1">
              {[{ key: null, label: "Todos", count: products.length }, ...filterLinks].map((f) => (
                <Link
                  key={f.key ?? "todos"}
                  href={filterHref(f.key)}
                  aria-current={ver === f.key ? "page" : undefined}
                  className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm ${ver === f.key ? "border-primary bg-accent font-medium" : "hover:bg-accent/60"}`}
                >
                  {f.label}
                  <span className="tabular text-muted-foreground">{f.count}</span>
                </Link>
              ))}
            </nav>
          ) : null}
          {q || ver ? (
            <p className="text-sm text-muted-foreground">
              {visible.length === 1 ? "1 producto" : `${visible.length} productos`}
              {q ? ` con “${q}”` : ""}
              {ver ? ` en “${FILTERS[ver].label}”` : ""}.{" "}
              <Link href="/dashboard/productos" className="font-medium text-primary hover:underline">
                Ver todos
              </Link>
            </p>
          ) : null}
          <ul className="grid grid-cols-1 gap-2 md:hidden">
            {visible.map((p) => {
              const profit = p.price - p.cost
              return (
                <li key={p.id} className={`space-y-3 rounded-xl border bg-card p-3 ${p.active ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <ProductPhoto productId={p.id} name={p.name} imageUrl={p.imageUrl} enabled={photos} className="size-12" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.category?.name ?? "Sin categoría"}
                        {kindOf(p)}
                        {p.sku ? ` · ${p.sku}${p.barcodes.length ? ` (+${p.barcodes.length})` : ""}` : ""}
                      </p>
                    </div>
                    {canManage ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <ProductDialog productId={p.id} initial={toForm(p)} currency={ctx.currency} categories={categoryNames} products={pickable} extras={extrasOf(p)} />
                        <ConfirmDelete
                          title="¿Eliminar este producto?"
                          description={`"${p.name}" se eliminará. Las ventas anteriores se mantienen en tu historial.`}
                          onConfirm={deleteProduct.bind(null, p.id)}
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-2 text-sm *:min-w-fit *:flex-1">
                    <div>
                      <p className="text-xs text-muted-foreground">Precio</p>
                      <p className="tabular font-medium">{money(p.price)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Ganas</p>
                      <p className={`tabular font-medium ${profit <= 0 ? "text-danger" : ""}`}>{money(profit)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Stock</p>
                      <StockBadge state={stockState(p)} stock={p.stock} unit={p.saleUnit} />
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className={visible.length ? "hidden overflow-hidden rounded-xl border bg-card md:block" : "hidden"}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Producto</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Ganas por unidad</TableHead>
                  <TableHead className="text-right">Margen</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Activo</TableHead>
                  {canManage ? <TableHead className="w-20" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((p) => {
                  const profit = p.price - p.cost
                  return (
                    <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                      <TableCell className="max-w-72 pl-4">
                        <div className="flex items-center gap-3">
                          <ProductPhoto productId={p.id} name={p.name} imageUrl={p.imageUrl} enabled={photos} className="size-10" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{p.name}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {p.category?.name ?? "Sin categoría"}
                        {kindOf(p)}
                              {p.sku ? ` · ${p.sku}${p.barcodes.length ? ` (+${p.barcodes.length})` : ""}` : ""}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="tabular text-right text-muted-foreground">{money(p.cost)}</TableCell>
                      <TableCell className="tabular text-right">{money(p.price)}</TableCell>
                      <TableCell className={`tabular text-right font-medium ${profit <= 0 ? "text-danger" : ""}`}>
                        {money(profit)}
                      </TableCell>
                      <TableCell className={`tabular text-right ${lowMargin(p) ? "font-medium text-warning" : ""}`}>{formatPercent(marginRatio(p.price, p.cost), 0)}</TableCell>
                      <TableCell>
                        <StockBadge state={stockState(p)} stock={p.stock} unit={p.saleUnit} />
                      </TableCell>
                      <TableCell>
                        <ActiveSwitch id={p.id} active={p.active} disabled={!canManage} />
                      </TableCell>
                      {canManage ? (
                        <TableCell className="pr-2">
                          <div className="flex items-center justify-end gap-1">
                            <ProductDialog productId={p.id} initial={toForm(p)} currency={ctx.currency} categories={categoryNames} products={pickable} extras={extrasOf(p)} />
                            <ConfirmDelete
                              title="¿Eliminar este producto?"
                              description={`"${p.name}" se eliminará. Las ventas anteriores se mantienen en tu historial.`}
                              onConfirm={deleteProduct.bind(null, p.id)}
                            />
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <Explainer title="¿Qué es el margen?">
            Es la parte del precio que te queda después de pagar el producto. Un margen de 40% significa que por cada {money(ref)} que
            vendes, unos {money(Math.round(ref * 0.4))} son ganancia antes de pagar arriendo, sueldos y otros gastos.
          </Explainer>
        </>
      )}
    </div>
  )
}
