"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowDownToLine, ClipboardCheck, Loader2, ScanLine, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { AppModal } from "@/components/app/app-modal"
import { QuantityInput } from "@/components/app/quantity-input"
import { ScanButton, type ScanFeedback } from "@/components/app/barcode-scanner"
import { useOfflineSales } from "@/components/app/offline-sales"
import { scanToast, useBarcodeScan, useFindScanned } from "@/components/app/scan-listener"
import { checkDigitProblem } from "@/lib/barcodes"
import { QuickAdd } from "@/components/sales/quick-add"
import { formatQuantity, roundQuantity } from "@/lib/units"
import { cn } from "@/lib/utils"
import { applyStockScan } from "@/server/actions/inventory"

export type ScanStockProduct = { id: string; name: string; codes: string[]; price: number; stock: number; trackStock: boolean; saleUnit: string }
type Mode = "IN" | "ADJUSTMENT"
type Line = { productId: string; quantity: number }

const MODES = [
  { value: "IN" as const, label: "Ingreso de mercadería", help: "Lo escaneado se suma al stock", icon: ArrowDownToLine },
  { value: "ADJUSTMENT" as const, label: "Conteo físico", help: "Lo contado reemplaza el stock", icon: ClipboardCheck },
]

/** Diferencia grande en un conteo: se marca para revisarla antes de guardar (un cero de más, un producto mal escaneado). */
const bigChange = (before: number, after: number) => Math.abs(after - before) >= 10 && Math.abs(after - before) >= Math.max(before, 1) * 0.5

/**
 * Ingreso y conteo con el lector: se escanea producto por producto (cada lectura suma 1, o el peso de una etiqueta
 * de balanza), se revisa la lista y recién al confirmar se guarda. Lo escaneado queda en este equipo hasta guardar,
 * así no se pierde si se cierra la ventana.
 */
export function ScanStockDialog({ products, currency }: { products: ScanStockProduct[]; currency: string }) {
  const router = useRouter()
  const businessId = useOfflineSales()?.businessId ?? ""
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<Mode>("IN")
  const [lines, setLines] = React.useState<Line[]>([])
  const [reviewing, setReviewing] = React.useState(false)
  const [saving, startSaving] = React.useTransition()
  const root = React.useRef<HTMLDivElement>(null)
  const findScanned = useFindScanned()
  const byId = React.useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const key = `os-escaneo-${businessId}`

  // Lo escaneado y no guardado se recupera al volver a abrir.
  React.useEffect(() => {
    if (!open) return
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { mode: Mode; lines: Line[] } | null
      if (saved && (saved.mode === "IN" || saved.mode === "ADJUSTMENT") && Array.isArray(saved.lines)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMode(saved.mode)
        setLines(saved.lines.filter((l) => byId.has(l.productId) && l.quantity >= 0))
      }
    } catch {
      // un borrador ilegible se ignora
    }
  }, [open, key, byId])
  React.useEffect(() => {
    if (!open) return
    try {
      if (lines.length) localStorage.setItem(key, JSON.stringify({ mode, lines }))
      else localStorage.removeItem(key)
    } catch {
      // sin espacio en el equipo: se sigue sin borrador
    }
  }, [open, key, mode, lines])

  function add(p: ScanStockProduct, quantity = 1): ScanFeedback {
    setReviewing(false)
    const now = roundQuantity((lines.find((l) => l.productId === p.id)?.quantity ?? 0) + quantity, p.saleUnit)
    setLines((ls) => {
      const rest = ls.filter((l) => l.productId !== p.id)
      // El último escaneado queda arriba, a la vista.
      return [{ productId: p.id, quantity: now }, ...rest]
    })
    return { ok: true, message: `${p.name}: ${formatQuantity(now, p.saleUnit)} ${mode === "IN" ? "para ingresar" : "contados"}` }
  }
  function addCode(code: string): ScanFeedback {
    const hit = findScanned(products, code)
    if (hit) return add(hit.product, hit.quantity ?? 1)
    if (checkDigitProblem(code)) return { ok: false, message: `El código ${code} salió incompleto o mal leído. Escanéalo de nuevo.` }
    return { ok: false, message: `No hay un producto con el código ${code}.` }
  }
  useBarcodeScan(
    (code) => {
      const r = addCode(code)
      scanToast(r.ok, r.message)
      return r.ok
    },
    { enabled: open, scope: root },
  )

  const rows = lines.flatMap((l) => {
    const p = byId.get(l.productId)
    if (!p) return []
    const after = mode === "IN" ? roundQuantity(p.stock + l.quantity, p.saleUnit) : l.quantity
    return [{ ...l, p, after, warn: mode === "ADJUSTMENT" ? bigChange(p.stock, after) : l.quantity >= 1000 }]
  })
  const warnings = rows.filter((r) => r.warn).length

  function save() {
    startSaving(async () => {
      const r = await applyStockScan({ type: mode, items: rows.map((r) => ({ productId: r.productId, quantity: r.quantity })) })
      if (!r.ok) return void toast.error(r.message)
      const failed = "failed" in r ? (r.failed ?? []) : []
      toast.success(r.message)
      if (failed.length) {
        // Quedan en la lista solo los que no se pudieron guardar, con el motivo.
        setLines((ls) => ls.filter((l) => failed.some((f) => f.productId === l.productId)))
        for (const f of failed.slice(0, 3)) toast.error(`${byId.get(f.productId)?.name ?? "Producto"}: ${f.message}`)
      } else {
        setLines([])
        try {
          localStorage.removeItem(key)
        } catch {
          // sin acceso al almacenamiento: no había borrador
        }
        setOpen(false)
      }
      setReviewing(false)
      router.refresh()
    })
  }

  return (
    <>
      <Button variant="outline" size="lg" className="h-10 px-4" onClick={() => setOpen(true)}>
        <ScanLine />
        Ingreso y conteo
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Ingreso y conteo con lector" description="Escanea cada producto: cada lectura suma 1 (o el peso de una etiqueta de balanza). Nada cambia hasta que confirmes.">
        <div ref={root} className="grid gap-4">
          <div role="radiogroup" aria-label="Qué vas a hacer" className="grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                disabled={saving}
                onClick={() => {
                  setMode(m.value)
                  setReviewing(false)
                }}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border bg-card px-2 py-3 text-center text-sm font-medium transition-colors hover:border-primary/50",
                  mode === m.value && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
                )}
              >
                <m.icon className="size-4" />
                {m.label}
                <span className="text-[11px] font-normal text-muted-foreground">{m.help}</span>
              </button>
            ))}
          </div>

          <QuickAdd products={products} onCode={addCode} onPick={(p) => add(p)} currency={currency} />
          <div className="flex *:h-10 *:w-full">
            <ScanButton continuous label="Escanear con la cámara" onResult={addCode} />
          </div>

          {rows.length ? (
            <ul className="divide-y rounded-xl border">
              {rows.map((r) => (
                <li key={r.productId} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5", r.warn && "bg-warning/10")}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.p.name}</p>
                    <p className={cn("text-xs", r.warn ? "font-medium text-foreground" : "text-muted-foreground")}>
                      {r.warn ? <AlertTriangle className="mr-1 inline size-3 text-warning" /> : null}
                      Stock {formatQuantity(r.p.stock, r.p.saleUnit)} y queda en {formatQuantity(r.after, r.p.saleUnit)}
                      {r.warn ? (mode === "IN" ? ". Revisa la cantidad" : ". Diferencia grande, revísala") : ""}
                    </p>
                  </div>
                  <QuantityInput
                    value={r.quantity}
                    unit={r.p.saleUnit}
                    onValueChange={(q) => {
                      setReviewing(false)
                      setLines((ls) => ls.map((l) => (l.productId === r.productId ? { ...l, quantity: q } : l)))
                    }}
                    aria-label={`${mode === "IN" ? "Cantidad que entra" : "Cantidad contada"} de ${r.p.name}`}
                    className="h-9 w-24 text-right"
                  />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Quitar ${r.p.name}`} onClick={() => setLines((ls) => ls.filter((l) => l.productId !== r.productId))}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              {mode === "IN" ? "Escanea lo que llegó. Si viene una caja de 12, escanea una vez y cambia la cantidad." : "Escanea lo que hay en la repisa. Solo se ajustan los productos que cuentes."}
            </p>
          )}

          {rows.length ? (
            reviewing ? (
              <div className="grid gap-2 rounded-xl border border-primary/40 bg-accent/40 p-3 text-sm">
                <p className="font-medium">
                  {mode === "IN"
                    ? `Se suma stock a ${rows.length === 1 ? "1 producto" : `${rows.length} productos`}.`
                    : `Se reemplaza el stock de ${rows.length === 1 ? "1 producto" : `${rows.length} productos`} por lo contado.`}
                  {warnings ? ` ${warnings === 1 ? "Uno tiene" : `${warnings} tienen`} una cantidad para revisar.` : ""}
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="flex-1" disabled={saving} onClick={() => setReviewing(false)}>
                    Volver a la lista
                  </Button>
                  <Button type="button" className="flex-1" disabled={saving} onClick={save}>
                    {saving ? <Loader2 className="animate-spin" /> : null}
                    Confirmar y guardar
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" size="lg" disabled={rows.some((r) => mode === "IN" && r.quantity <= 0)} onClick={() => setReviewing(true)}>
                Revisar y guardar
              </Button>
            )
          ) : null}
        </div>
      </AppModal>
    </>
  )
}
