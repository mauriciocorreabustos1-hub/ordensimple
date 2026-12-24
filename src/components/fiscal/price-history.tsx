import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMoney } from "@/lib/currency"
import { formatDate } from "@/lib/dates"
import { cn } from "@/lib/utils"
import type { PriceHistory as History } from "@/server/queries/fiscal"

const SHOWN = 30

/** Cuánto ha cobrado un proveedor por cada producto, según sus facturas aprobadas. */
export function PriceHistory({ prices, currency, timezone }: { prices: History[]; currency: string; timezone: string }) {
  const money = (n: number) => formatMoney(n, currency)
  const short = (d: Date) => formatDate(d, timezone, { day: "numeric", month: "short", year: "2-digit" })
  // Primero lo que cambió de precio en la última compra.
  const change = (p: History) => (p.entries[1] ? p.entries[0].unitCost / p.entries[1].unitCost - 1 : 0)
  const list = [...prices].sort((a, b) => Math.abs(change(b)) - Math.abs(change(a)) || a.name.localeCompare(b.name, "es")).slice(0, SHOWN)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Precios de compra</CardTitle>
        <CardDescription>Por unidad y con impuestos, según las facturas que aprobaste en OrdenFiscal.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {list.map((p) => {
            const c = change(p)
            return (
              <li key={p.key}>
                <details className="group py-2.5 text-sm">
                  <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {short(p.entries[0].date)}
                        {p.entries[1] ? `, antes ${money(p.entries[1].unitCost)}` : ", primera compra"}
                      </span>
                    </span>
                    {Math.abs(c) >= 0.005 ? <span className={cn("tabular", c > 0 ? "text-danger" : "text-success")}>{`${c > 0 ? "Subió" : "Bajó"} ${Math.abs(c * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })} %`}</span> : null}
                    <span className="tabular w-20 text-right font-semibold">{money(p.entries[0].unitCost)}</span>
                  </summary>
                  <ul className="mt-2 space-y-1 border-l pl-3">
                    {p.entries.slice(0, 12).map((e) => (
                      <li key={e.documentId} className="flex justify-between gap-3">
                        <Link href={`/dashboard/fiscal/${e.documentId}`} className="text-muted-foreground hover:text-primary">
                          {short(e.date)}
                          {e.folio ? `, N° ${e.folio}` : ""}
                        </Link>
                        <span className="tabular">{money(e.unitCost)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            )
          })}
        </ul>
        {prices.length > SHOWN ? <p className="mt-3 text-xs text-muted-foreground">Mostramos {SHOWN} de {prices.length} productos.</p> : null}
      </CardContent>
    </Card>
  )
}
