import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AlertTriangle, ArrowLeft, CheckCircle2, Download } from "lucide-react"
import { ConfirmDelete } from "@/components/app/confirm-delete"
import { ProGate } from "@/components/app/pro-gate"
import { ApproveForm } from "@/components/fiscal/approve-form"
import { DocumentForm } from "@/components/fiscal/document-form"
import { StatusButton } from "@/components/fiscal/status-buttons"
import { Button } from "@/components/ui/button"
import { formatMoney } from "@/lib/currency"
import { formatDate, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { docLabel, isCreditNote, SOURCE_LABEL, SOURCE_RANK, type FiscalSource } from "@/lib/fiscal"
import { formatRut } from "@/lib/rut"
import { cn } from "@/lib/utils"
import { fiscalOpen } from "@/server/fiscal"
import { getFiscalDocument } from "@/server/queries/fiscal"
import { deleteFiscalDocument } from "@/server/actions/fiscal"
import { requireBusiness, requirePermission } from "@/server/session"

export const metadata: Metadata = { title: "Documento" }

export default async function FiscalDocumentPage({ params }: PageProps<"/dashboard/fiscal/[id]">) {
  const ctx = await requireBusiness()
  requirePermission(ctx, "suppliers:manage")
  if (!fiscalOpen(ctx)) return <ProGate title="OrdenFiscal" description="Tus facturas de compra y venta en un solo lugar." />
  const { id } = await params
  const [found, categories] = await Promise.all([
    getFiscalDocument(ctx.businessId, id),
    db.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  if (!found) notFound()
  const { doc, check } = found
  const money = (n: number) => formatMoney(n, ctx.currency)
  const day = (d: Date) => formatDate(d, ctx.timezone)
  const key = (d: Date | null) => (d ? toDateKey(d, ctx.timezone) : "")
  const purchase = doc.direction === "PURCHASE"
  const review = doc.status === "REVIEW"
  const editable = review && SOURCE_RANK[doc.source as FiscalSource] < SOURCE_RANK.rcv
  const figures = [
    ["Neto", doc.net],
    ["Exento", doc.exempt],
    ["IVA", doc.vat],
    ["IVA no recuperable", doc.vatLost],
    ["Otros impuestos", doc.otherTax],
  ].filter((f): f is [string, number] => f[1] !== 0)
  const link = doc.payable
    ? { href: "/dashboard/proveedores", text: doc.payable.paidAt ? `Pagada: ${doc.payable.description}` : `Pago pendiente: debes ${money(doc.payable.amount - doc.payable.paidAmount)}, vence el ${day(doc.payable.dueDate)}` }
    : doc.expense
      ? { href: "/dashboard/gastos", text: `Gasto: ${doc.expense.description}, ${money(doc.expense.amount)}` }
      : doc.sale
        ? { href: "/dashboard/ventas", text: `Venta del ${day(doc.sale.date)} por ${money(doc.sale.total)}` }
        : null

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-3">
        <Link href={`/dashboard/fiscal?mes=${doc.period}${purchase ? "" : "&ver=ventas"}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          OrdenFiscal
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              {docLabel(doc.type)}
              {doc.folio ? ` N° ${doc.folio}` : ""}
            </h1>
            <p className="text-sm text-muted-foreground">
              {[purchase ? "Compra" : "Venta", doc.partyName, formatRut(doc.partyRut), doc.date ? day(doc.date) : null].filter(Boolean).join(", ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {doc.file ? (
              <Button variant="outline" asChild>
                <a href={`/dashboard/fiscal/${doc.id}/archivo`} download>
                  <Download />
                  Original
                </a>
              </Button>
            ) : null}
            <StatusButton key={doc.status} id={doc.id} to={review ? "DISCARDED" : "REVIEW"} />
            {doc.status !== "APPROVED" ? (
              <ConfirmDelete title="¿Eliminar este documento?" description="Se borran sus datos y su archivo. No se puede deshacer. Tus gastos y tu stock no cambian." onConfirm={deleteFiscalDocument.bind(null, doc.id)} redirectTo={`/dashboard/fiscal?mes=${doc.period}`} />
            ) : null}
          </div>
        </div>
      </div>

      <section className="grid gap-5 rounded-2xl border bg-card p-5 md:grid-cols-[minmax(0,1fr)_17rem] md:gap-8">
        <div className="space-y-3 text-sm">
          {check.issues.length ? (
            <ul className="space-y-2">
              {check.issues.map((i) => (
                <li key={i.text} className={cn("flex gap-2", i.blocks && "text-danger")}>
                  <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", !i.blocks && "text-warning")} />
                  {i.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
              Las cifras cuadran: neto, IVA y total.
            </p>
          )}
          <p className="text-muted-foreground">
            Origen: {SOURCE_LABEL[doc.source as FiscalSource]}
            {doc.inRcv && doc.source !== "rcv" ? ". También está en el registro del SII que subiste" : ""}
            {doc.stamped && doc.source === "ia" ? ". El tipo, el folio, la fecha y el total salen del timbre" : ""}.
          </p>
          {link ? (
            <p>
              <Link href={link.href} className="font-medium text-primary hover:underline">
                {link.text}
              </Link>
            </p>
          ) : null}
        </div>
        <dl className="space-y-1.5 text-sm md:border-l md:pl-8">
          {figures.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular">{money(value)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular">{money(doc.total)}</dd>
          </div>
        </dl>
      </section>

      {editable ? (
        <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Compara con el documento</h2>
          <DocumentForm
            key={doc.updatedAt.getTime()}
            id={doc.id}
            initial={{
              direction: purchase ? "PURCHASE" : "SALE",
              type: doc.type,
              folio: doc.folio ?? "",
              partyRut: formatRut(doc.partyRut),
              partyName: doc.partyName ?? "",
              date: key(doc.date),
              dueDate: key(doc.dueDate),
              net: doc.net,
              exempt: doc.exempt,
              vat: doc.vat,
              otherTax: doc.otherTax,
              total: doc.total,
            }}
          />
        </section>
      ) : null}

      {review ? (
        <ApproveForm
          key={`a${doc.updatedAt.getTime()}`}
          id={doc.id}
          purchase={purchase}
          credit={isCreditNote(doc.type)}
          items={found.items.map((i) => ({
            id: i.id,
            description: i.description,
            quantity: i.quantity,
            unit: i.unit,
            lineCost: i.lineCost,
            applied: Boolean(i.appliedAt),
            productId: i.productId ?? i.match?.productId ?? null,
            factor: i.productId ? i.factor : (i.match?.factor ?? 1),
            sure: Boolean(i.productId || i.match?.sure),
            why: i.match?.why ?? null,
          }))}
          products={found.products.map(({ id, name, cost, stock, trackStock }) => ({ id, name, cost, stock, trackStock }))}
          suppliers={found.suppliers.map(({ id, name }) => ({ id, name }))}
          supplierId={found.suggestedSupplierId}
          partyName={doc.partyName ?? ""}
          options={found.options.map((o) => ({ kind: o.kind, id: o.id, text: o.text, date: day(o.date), amount: o.amount }))}
          discount={found.discount}
          categories={categories}
          today={toDateKey(new Date(), ctx.timezone)}
          issueDate={key(doc.date)}
          dueDate={key(doc.dueDate)}
          blocked={check.issues.some((i) => i.blocks)}
          linked={Boolean(link)}
        />
      ) : found.items.length ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Detalle</h2>
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {found.items.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-medium">{i.description}</span>
                  {i.appliedAt ? <span className="text-muted-foreground">Aplicado en {found.products.find((p) => p.id === i.productId)?.name ?? "un producto"}</span> : null}
                </span>
                <span className="tabular shrink-0">{money(i.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
