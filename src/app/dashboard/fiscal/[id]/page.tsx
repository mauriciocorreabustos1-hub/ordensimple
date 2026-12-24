import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AlertTriangle, ArrowLeft, CheckCircle2, Download } from "lucide-react"
import { ConfirmDelete } from "@/components/app/confirm-delete"
import { ProGate } from "@/components/app/pro-gate"
import { ApproveForm } from "@/components/fiscal/approve-form"
import { ItemsForm } from "@/components/fiscal/items-form"
import { VatForm } from "@/components/fiscal/vat-form"
import { PayableActions } from "@/components/contacts/payables"
import { DocumentForm } from "@/components/fiscal/document-form"
import { StatusButton } from "@/components/fiscal/status-buttons"
import { Button } from "@/components/ui/button"
import { formatMoney } from "@/lib/currency"
import { formatDate, toDateKey } from "@/lib/dates"
import { db } from "@/lib/db"
import { DOC_TYPES, docLabel, isCreditNote, isDebitNote, plain, SOURCE_LABEL, SOURCE_RANK, taxPeriods, type FiscalSource } from "@/lib/fiscal"
import { formatRut } from "@/lib/rut"
import { cn } from "@/lib/utils"
import { fiscalOpen } from "@/server/fiscal"
import { getFiscalDocument, monthBounds } from "@/server/queries/fiscal"
import { deleteFiscalDocument } from "@/server/actions/fiscal"
import { requireBusiness, requirePermission } from "@/server/session"

export const metadata: Metadata = { title: "Documento" }

export default async function FiscalDocumentPage({ params }: PageProps<"/dashboard/fiscal/[id]">) {
  const ctx = await requireBusiness()
  requirePermission(ctx, "suppliers:manage")
  if (!fiscalOpen(ctx)) return <ProGate title="OrdenFiscal" description="Tus facturas de compra y venta en un solo lugar." />
  const { id } = await params
  const [found, categories] = await Promise.all([
    getFiscalDocument(ctx.businessId, id, ctx.timezone),
    db.expenseCategory.findMany({ where: { businessId: ctx.businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  if (!found) notFound()
  const { doc, check, credit, payment, referenced } = found
  const money = (n: number) => formatMoney(n, ctx.currency)
  const day = (d: Date) => formatDate(d, ctx.timezone)
  const key = (d: Date | null) => (d ? toDateKey(d, ctx.timezone) : "")
  const short = (d: Date) => formatDate(d, ctx.timezone, { day: "numeric", month: "short" })
  const monthName = (m: string) => formatDate(monthBounds(m, ctx.timezone).from, ctx.timezone, { month: "long", year: "numeric" })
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
  const lastOf = (k: string) => {
    const p = found.lastPrices.find((x) => x.key === k)
    return p ? { cost: p.cost, date: short(p.date) } : null
  }
  const link = doc.payable
    ? { href: "/dashboard/proveedores", text: doc.adjusted ? `Ajustó lo que debes de ${doc.payable.description}` : doc.payable.paidAt ? "Pagada" : `Debes ${money(doc.payable.amount - doc.payable.paidAmount)}, ${payment?.state === "vencida" ? "venció" : "vence"} el ${day(doc.payable.dueDate)}` }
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
              {[purchase ? "Compra" : "Venta", doc.partyName, formatRut(doc.partyRut), doc.date ? `emitida el ${day(doc.date)}` : null].filter(Boolean).join(", ")}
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
          {found.verified ? null : (
            <p className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              Sin verificar: falta su XML o verlo en el registro del SII. Súbelos y se completa solo.
            </p>
          )}
          {found.twins.map((t) => (
            <p key={t.id} className="flex gap-2 text-danger">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                Puede estar repetido: mismo RUT, total y fechas que{" "}
                <Link href={`/dashboard/fiscal/${t.id}`} className="font-medium underline underline-offset-4">
                  {docLabel(t.type)}
                  {t.folio ? ` N° ${t.folio}` : ""}
                </Link>
                .
              </span>
            </p>
          ))}
          {found.orphanNote ? (
            <p className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              {doc.refFolio ? `Corrige ${doc.refType ? docLabel(doc.refType).toLowerCase() : "el documento"} N° ${doc.refFolio}, que no está en OrdenFiscal.` : "No se sabe qué factura corrige."}
            </p>
          ) : null}
          {referenced ? (
            <p>
              Corrige{" "}
              <Link href={`/dashboard/fiscal/${referenced.id}`} className="font-medium text-primary hover:underline">
                {docLabel(referenced.type)} N° {referenced.folio}
              </Link>
              {isCreditNote(doc.type) && doc.total > referenced.total ? <span className="text-danger">. Resta más que el total de esa factura ({money(referenced.total)}).</span> : "."}
            </p>
          ) : null}
          {found.notes.map((n) => (
            <p key={n.id}>
              La corrige{" "}
              <Link href={`/dashboard/fiscal/${n.id}`} className="font-medium text-primary hover:underline">
                {docLabel(n.type)}
                {n.folio ? ` N° ${n.folio}` : ""}
              </Link>{" "}
              por {money(n.total)}.
            </p>
          ))}
          {credit && (found.verified || credit.state === "no" || doc.period !== found.issued) ? (
            <p>
              <span className="font-medium">IVA:</span> <span className={cn(credit.state === "revisar" && "text-danger")}>{credit.text}</span>
              {doc.period !== found.issued ? ` Se declara en ${monthName(doc.period)}.` : ""}
            </p>
          ) : null}
          {link ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link href={link.href} className="font-medium text-primary hover:underline">
                {link.text}
              </Link>
              {payment?.owed && doc.payable ? <PayableActions payOnly id={doc.payable.id} label={doc.payable.description} amount={payment.owed} paid={doc.payable.paidAmount} currency={ctx.currency} timezone={ctx.timezone} /> : null}
            </div>
          ) : null}
          {doc.payable?.payments.length && !doc.adjusted ? (
            <p className="text-muted-foreground">Pagos: {doc.payable.payments.map((p) => `${money(p.amount)} el ${day(p.paidAt ?? p.date)}`).join(", ")}.</p>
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

      {review && purchase && found.issued ? (
        <section className="rounded-2xl border bg-card p-4 sm:p-5">
          <VatForm
            key={`v${doc.updatedAt.getTime()}`}
            id={doc.id}
            period={doc.period}
            periods={[...new Set([...taxPeriods(found.issued), doc.period])].sort().map((value) => ({ value, label: monthName(value) }))}
            locked={doc.inRcv}
            noVat={doc.noVat}
            canCredit={Boolean(doc.type && DOC_TYPES[doc.type]?.credit)}
          />
        </section>
      ) : null}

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
              ...found.figures,
              total: doc.total,
            }}
          />
        </section>
      ) : null}

      {review && purchase && doc.source !== "xml" && !found.items.some((i) => i.appliedAt) ? (
        <ItemsForm key={`i${doc.updatedAt.getTime()}`} id={doc.id} net={doc.net + doc.exempt} initial={found.items.map(({ description, quantity, amount, exempt }) => ({ description, quantity, amount, exempt }))} />
      ) : null}

      {review ? (
        <ApproveForm
          key={`a${doc.updatedAt.getTime()}`}
          id={doc.id}
          purchase={purchase}
          credit={isCreditNote(doc.type)}
          debit={isDebitNote(doc.type)}
          arrivals={Object.fromEntries(found.arrivals.map((a) => [a.productId, { quantity: a.quantity, date: short(a.date) }]))}
          lastCosts={Object.fromEntries(found.lastPrices.map((p) => [p.key, { cost: p.cost, date: short(p.date) }]))}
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
            last: lastOf(plain(i.description)),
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
