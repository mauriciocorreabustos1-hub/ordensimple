import type { Metadata } from "next"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Download, FileArchive, FileSpreadsheet, FileText, ReceiptText, ShoppingBag, Truck } from "lucide-react"
import { EmptyState } from "@/components/app/empty-state"
import { Explainer } from "@/components/app/explainer"
import { PageHeader } from "@/components/app/page-header"
import { ProGate } from "@/components/app/pro-gate"
import { StatCard, STAT_GROUP } from "@/components/app/stat-card"
import { FiscalImport } from "@/components/fiscal/fiscal-import"
import { FiscalSettingsButton, FiscalSettingsForm } from "@/components/fiscal/fiscal-settings"
import { ReceiptsForm, ReconcileButton } from "@/components/fiscal/month-tools"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { formatMoney } from "@/lib/currency"
import { formatDate, toMonthKey } from "@/lib/dates"
import { addMonths, docLabel, signOf } from "@/lib/fiscal"
import { monthKey } from "@/lib/fiscal-input"
import { formatRut } from "@/lib/rut"
import { cn } from "@/lib/utils"
import { fiscalOpen, fiscalSettings } from "@/server/fiscal"
import { trackFeature } from "@/server/feature-usage"
import { getFiscalMonth, monthBounds, type FiscalRow } from "@/server/queries/fiscal"
import { requireBusiness, requirePermission } from "@/server/session"

export const metadata: Metadata = { title: "OrdenFiscal" }

const ABOUT = "Tus facturas de compra y venta en un solo lugar, comparadas con lo que anotas."
const PAGE = 60

function State({ d }: { d: FiscalRow }) {
  if (d.status === "DISCARDED") return <Badge variant="outline">Descartado</Badge>
  if (d.payment?.owed) return <Badge className={d.payment.state === "vencida" ? "bg-danger/15 text-danger" : "bg-warning/20 text-foreground"}>{d.payment.text}</Badge>
  if (d.payment) return <Badge className="bg-success/15 text-success">Pagada</Badge>
  if (d.status === "APPROVED") return <Badge className="bg-success/15 text-success">{d.linked ? "Registrado" : "Archivado"}</Badge>
  if (d.check.level === "baja") return <Badge className="bg-danger/15 text-danger">Falta corregir</Badge>
  return <Badge className="bg-warning/20 text-foreground">Por revisar</Badge>
}

export default async function FiscalPage({ searchParams }: PageProps<"/dashboard/fiscal">) {
  const ctx = await requireBusiness()
  requirePermission(ctx, "suppliers:manage")
  if (ctx.business.country !== "CL") {
    return (
      <div className="space-y-6">
        <PageHeader trial title="OrdenFiscal" description={ABOUT} />
        <EmptyState icon={ReceiptText} title="Solo para negocios de Chile" description="OrdenFiscal lee los documentos tributarios del SII. Puedes cambiar el país en Configuración, sección Negocio." />
      </div>
    )
  }
  if (!fiscalOpen(ctx)) return <ProGate title="OrdenFiscal" description={ABOUT} />
  trackFeature(ctx.businessId, ctx.timezone, "fiscal")

  const settings = await fiscalSettings(ctx.businessId)
  if (!settings.rut) {
    return (
      <div className="space-y-6">
        <PageHeader trial title="OrdenFiscal" description={ABOUT} />
        <div className="max-w-xl rounded-2xl border bg-card p-5 sm:p-6">
          <FiscalSettingsForm rut="" ai={settings.aiAccepted} aiReady={settings.aiReady} />
        </div>
      </div>
    )
  }

  const params = await searchParams
  const thisMonth = toMonthKey(new Date(), ctx.timezone)
  const asked = monthKey.safeParse(params.mes)
  // Una factura de este mes se puede declarar en uno de los dos siguientes: también se pueden abrir.
  const lastMonth = addMonths(thisMonth, 2)
  const month = asked.success && asked.data <= lastMonth ? asked.data : thisMonth
  const view = params.ver === "ventas" ? "SALE" : "PURCHASE"
  const FILTERS = { pendientes: (d: FiscalRow) => d.status === "REVIEW", porpagar: (d: FiscalRow) => Boolean(d.payment?.owed), sinverificar: (d: FiscalRow) => !d.verified && d.status !== "DISCARDED", inventario: (d: FiscalRow) => unstocked.has(d.id) }
  const filter = typeof params.estado === "string" && Object.hasOwn(FILTERS, params.estado) ? (params.estado as keyof typeof FILTERS) : null
  const page = Math.max(1, Math.min(200, Number(params.pagina) || 1))
  const data = await getFiscalMonth(ctx.businessId, month, ctx.timezone)
  const { totals: t } = data
  const unstocked = new Set(data.unstocked)
  const money = (n: number) => formatMoney(n, ctx.currency)
  const monthText = formatDate(monthBounds(month, ctx.timezone).from, ctx.timezone, { month: "long", year: "numeric" })
  const label = monthText.charAt(0).toUpperCase() + monthText.slice(1)
  const href = (o: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ mes: month, ver: view === "SALE" ? "ventas" : undefined, estado: filter ?? undefined, ...o }).filter((e): e is [string, string] => Boolean(e[1])))
    return `/dashboard/fiscal?${q}`
  }
  const inView = data.docs.filter((d) => d.direction === view)
  const list = filter ? inView.filter(FILTERS[filter]) : inView
  const count = (k: keyof typeof FILTERS) => inView.filter(FILTERS[k]).length
  const chips = (
    [
      ["pendientes", `${count("pendientes")} por revisar`],
      ["porpagar", `${count("porpagar")} por pagar`],
      ["sinverificar", `${count("sinverificar")} sin verificar`],
      ["inventario", `${count("inventario")} sin sumar al inventario`],
    ] as const
  ).filter(([k]) => count(k) || filter === k)
  const shown = list.slice(0, page * PAGE)
  const missing = new Set(data.notInRcv)
  const salesGap = data.recordedSales.total - t.salesTotal
  const hasSales = t.sales.count > 0 || data.receipts.receipts > 0 || data.receipts.receiptsExempt > 0

  return (
    <div className="space-y-6">
      <PageHeader
        trial
        title="OrdenFiscal"
        description={ABOUT}
        actions={
          <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
            <Button variant="outline" size="icon" asChild>
              <Link href={href({ mes: addMonths(month, -1), estado: undefined })} aria-label="Mes anterior">
                <ChevronLeft />
              </Link>
            </Button>
            <span className="min-w-32 text-center text-sm font-medium">{label}</span>
            {month >= lastMonth ? (
              <Button variant="outline" size="icon" disabled aria-label="Mes siguiente">
                <ChevronRight />
              </Button>
            ) : (
              <Button variant="outline" size="icon" asChild>
                <Link href={href({ mes: addMonths(month, 1), estado: undefined })} aria-label="Mes siguiente">
                  <ChevronRight />
                </Link>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download />
                  Informe
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <a href={`/dashboard/fiscal/exportar?mes=${month}&formato=pdf`} download>
                    <FileText /> PDF para el contador
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={`/dashboard/fiscal/exportar?mes=${month}&formato=excel`} download>
                    <FileSpreadsheet /> Excel con el detalle
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={`/dashboard/fiscal/exportar?mes=${month}&formato=zip`} download>
                    <FileArchive /> Archivos originales
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <FiscalSettingsButton rut={formatRut(settings.rut)} ai={settings.aiAccepted} aiReady={settings.aiReady} />
          </div>
        }
      />

      <FiscalImport aiOn={settings.aiReady && settings.aiAccepted} />

      <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-4 ${STAT_GROUP}`}>
        <StatCard compactOnMobile label="Compras" value={money(t.purchases.total)} icon={Truck} tone="expenses" hint={data.owed ? `Debes ${money(data.owed)}` : t.purchases.count === 1 ? "1 documento" : `${t.purchases.count} documentos`} />
        <StatCard compactOnMobile label="IVA que descuentas" value={money(t.credit)} hint={data.toConfirm ? `${money(data.toConfirm)} por confirmar` : "Solo facturas y sus notas"} />
        <StatCard compactOnMobile label="Ventas" value={money(t.salesTotal)} icon={ShoppingBag} tone="sales" hint={data.receipts.receipts || data.receipts.receiptsExempt ? "Facturas y boletas" : "Solo facturas: anota tus boletas abajo"} />
        <StatCard compactOnMobile label="IVA de tus ventas" value={money(t.debit)} hint={hasSales ? (t.balance >= 0 ? `${money(t.balance)} más que el de tus compras` : `${money(-t.balance)} menos que el de tus compras`) : undefined} />
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Compras o ventas" className="flex gap-1 rounded-xl bg-muted p-1 text-sm font-medium">
            {(
              [
                ["PURCHASE", "Compras", undefined],
                ["SALE", "Ventas", "ventas"],
              ] as const
            ).map(([v, text, ver]) => (
              <Link key={v} href={href({ ver, estado: undefined })} scroll={false} aria-current={view === v ? "page" : undefined} className={cn("rounded-lg px-4 py-2 text-muted-foreground", view === v && "bg-card text-foreground shadow-xs")}>
                {text}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            {chips.map(([k, text]) => (
              <Button key={k} variant={filter === k ? "secondary" : "ghost"} size="sm" asChild>
                <Link href={href({ estado: filter === k ? undefined : k })} scroll={false} aria-current={filter === k ? "true" : undefined}>
                  {filter === k ? "Ver todos" : text}
                </Link>
              </Button>
            ))}
            {data.docs.some((d) => d.status !== "DISCARDED" && !d.linked) ? <ReconcileButton month={month} /> : null}
          </div>
        </div>
        {list.length ? (
          <>
            <ul className="divide-y rounded-2xl border bg-card">
              {shown.map((d) => (
                <li key={d.id}>
                  <Link href={`/dashboard/fiscal/${d.id}`} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-accent/50 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto_8.5rem]", d.status === "DISCARDED" && "opacity-60")}>
                    <span className="tabular hidden text-sm text-muted-foreground sm:block">{d.date ? formatDate(d.date, ctx.timezone, { day: "numeric", month: "short" }) : "Sin fecha"}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{d.supplier?.name ?? d.partyName ?? (formatRut(d.partyRut) || (view === "SALE" ? "Sin cliente" : "Sin proveedor"))}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {docLabel(d.type)}
                        {d.folio ? ` N° ${d.folio}` : ""}
                        <span className="sm:hidden">{d.date ? `, ${formatDate(d.date, ctx.timezone, { day: "numeric", month: "short" })}` : ""}</span>
                        {d.issued && d.issued !== d.period ? `, se declara en ${label.toLowerCase()}` : ""}
                        {d.credit?.state === "no" && d.vatLost ? ", sin descontar IVA" : ""}
                        {missing.has(d.id) ? ", no está en el registro del SII" : d.verified ? "" : ", sin verificar"}
                      </span>
                    </span>
                    <span className="tabular text-right font-semibold">{signOf(d.type) < 0 ? `− ${money(d.total)}` : money(d.total)}</span>
                    <span className="col-start-2 justify-self-end sm:col-start-auto">
                      <State d={d} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {shown.length < list.length ? (
              <div className="flex justify-center">
                <Button variant="outline" asChild>
                  <Link href={href({ pagina: String(page + 1) })} scroll={false}>
                    Ver más ({list.length - shown.length})
                  </Link>
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            icon={ReceiptText}
            title={filter ? "Nada pendiente aquí" : view === "SALE" ? "Sin facturas de venta este mes" : "Sin facturas de compra este mes"}
            description={filter ? undefined : `Sube los XML o el Registro de Compras y Ventas de ${monthText}.`}
          />
        )}
        {data.elsewhere.map((e) => (
          <p key={e.period} className="text-sm text-muted-foreground">
            {e.count === 1 ? "1 compra emitida este mes se declara" : `${e.count} compras emitidas este mes se declaran`} en{" "}
            <Link href={href({ mes: e.period, ver: undefined, estado: undefined })} className="font-medium text-primary hover:underline">
              {formatDate(monthBounds(e.period, ctx.timezone).from, ctx.timezone, { month: "long", year: "numeric" })}
            </Link>
            .
          </p>
        ))}
        {data.unread ? <p className="text-sm text-muted-foreground">{data.unread === 1 ? "1 documento tiene datos por corregir y no suma" : `${data.unread} documentos tienen datos por corregir y no suman`} en los totales.</p> : null}
      </section>

      <section className="grid gap-5 rounded-2xl border bg-card p-5 lg:grid-cols-2 lg:gap-8">
        <div className="space-y-3">
          <h2 className="font-semibold">Comparado con lo que anotaste</h2>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt>Ventas en OrdenSimple</dt>
              <dd className="tabular font-medium">{money(data.recordedSales.total)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Ventas en facturas y boletas</dt>
              <dd className="tabular font-medium">{money(t.salesTotal)}</dd>
            </div>
            {hasSales ? (
              <div className="flex justify-between gap-4 border-t pt-2.5">
                <dt>{salesGap === 0 ? "Calzan" : salesGap > 0 ? "Anotaste ventas que no están en tus documentos" : "Tus documentos suman más que lo que anotaste"}</dt>
                <dd className={cn("tabular font-semibold", salesGap !== 0 && "text-danger")}>{money(Math.abs(salesGap))}</dd>
              </div>
            ) : null}
            {data.looseExpenses.count ? (
              <div className="flex justify-between gap-4 border-t pt-2.5">
                <dt>
                  {data.looseExpenses.count === 1 ? "1 gasto anotado con factura" : `${data.looseExpenses.count} gastos anotados con factura`} sin su documento
                </dt>
                <dd className="tabular font-semibold">{money(data.looseExpenses.total)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        <div className="space-y-3">
          <h2 className="font-semibold">Tus boletas</h2>
          <p className="text-sm text-muted-foreground">El SII informa las boletas solo como total del mes. Cópialo del resumen de ventas del registro.</p>
          <ReceiptsForm key={month} month={month} {...data.receipts} />
        </div>
      </section>

      <Explainer title="OrdenFiscal no está conectado al SII">
        Trabaja con los archivos que tú descargas de sii.cl y nunca te pide tu clave. No emite ni envía documentos, y no comprueba en el SII si una factura es válida. Los totales salen de lo que subiste: tu contador confirma la declaración.
      </Explainer>
    </div>
  )
}
