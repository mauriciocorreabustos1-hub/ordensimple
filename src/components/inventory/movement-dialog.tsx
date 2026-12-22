"use client"

import { allowsDecimals, formatQuantity, parseQuantity, SALE_UNIT_INFO, saleUnitOf } from "@/lib/units"
import * as React from "react"
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { ScanButton } from "@/components/app/barcode-scanner"
import { findByCode } from "@/lib/barcodes"
import { useBarcodeScan } from "@/components/app/scan-listener"
import { formatNumber } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { createInventoryMovement } from "@/server/actions/inventory"

export type MovementProduct = { id: string; name: string; stock: number; trackStock: boolean; codes?: string[]; saleUnit?: string; /** Lotes con stock, primero el que vence antes ("AAAA-MM-DD"). */ lots?: { id: string; code: string | null; remaining: number; date: string }[] }
type MovementType = "IN" | "OUT" | "ADJUSTMENT" | "WASTE"

const TYPES: { value: MovementType; label: string; help: string; icon: typeof Plus }[] = [
  { value: "IN", label: "Entrada", help: "Llegó mercadería", icon: ArrowDownToLine },
  { value: "WASTE", label: "Merma", help: "Vencido, dañado o perdido", icon: Trash2 },
  { value: "OUT", label: "Salida", help: "Préstamo, traslado u otro", icon: ArrowUpFromLine },
  { value: "ADJUSTMENT", label: "Ajuste", help: "Contaste y corriges", icon: ClipboardCheck },
]

/** Motivos de merma: así después se sabe cuánto se pierde por vencimientos, daños o robos. */
const WASTE_REASONS = ["Vencido", "Dañado o roto", "Robo o pérdida", "Consumo propio"]

export function MovementDialog({
  products,
  defaultProductId,
  defaultType = "IN",
  defaultLotId,
  compact = false,
  label,
  allowWaste = true,
}: {
  /** El plan incluye merma y vencidos (si no, la opción aparece con la etiqueta Pro). */
  allowWaste?: boolean
  products: MovementProduct[]
  defaultProductId?: string
  defaultType?: MovementType
  /** Lote del que sale (para botar uno en particular). */
  defaultLotId?: string
  /** Botón pequeño para usar dentro de una fila de producto. */
  compact?: boolean
  /** Texto del botón compacto. */
  label?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [productId, setProductId] = React.useState(defaultProductId ?? "")
  // Con el lector, escanear elige el producto (no cambia cantidades ni guarda nada).
  const formRef = React.useRef<HTMLFormElement>(null)
  useBarcodeScan(
    (code) => {
      const found = findByCode(products, code)
      if (found) {
        setProductId(found.id)
        toast.success(found.name)
      } else toast.error(`No hay un producto con el código ${code}.`)
      return Boolean(found)
    },
    { enabled: open, scope: formRef },
  )
  const [type, setType] = React.useState<MovementType>(defaultType)
  const [quantity, setQuantity] = React.useState("")
  const [reason, setReason] = React.useState(defaultType === "WASTE" ? WASTE_REASONS[0] : "")
  const [expiresAt, setExpiresAt] = React.useState("")
  const [lotCode, setLotCode] = React.useState("")
  const [lotId, setLotId] = React.useState(defaultLotId ?? "")
  const [pending, startTransition] = React.useTransition()

  const product = products.find((p) => p.id === productId)
  const lots = type === "OUT" || type === "WASTE" ? (product?.lots ?? []) : []
  const lot = lots.find((l) => l.id === lotId)
  const qty = quantity === "" ? 0 : (parseQuantity(quantity, product?.saleUnit) ?? 0)
  const stockText = (n: number) => (allowsDecimals(product?.saleUnit) ? formatQuantity(n, product?.saleUnit) : `${formatNumber(n)} unidades`)
  const result = product
    ? type === "IN"
      ? product.stock + qty
      : type === "OUT" || type === "WASTE"
        ? product.stock - qty
        : qty
    : null

  function reset() {
    setProductId(defaultProductId ?? "")
    setType(defaultType)
    setQuantity("")
    setExpiresAt("")
    setLotCode("")
    setLotId(defaultLotId ?? "")
    setReason(defaultType === "WASTE" ? WASTE_REASONS[0] : "")
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!productId) return toast.error("Elige un producto")
    if (quantity === "" || (type !== "ADJUSTMENT" && qty <= 0)) return toast.error("Ingresa la cantidad")
    if (lot && qty > lot.remaining) return toast.error(`De ese lote quedan ${stockText(lot.remaining)}`)
    startTransition(async () => {
      const r = await createInventoryMovement({ productId, type, quantity: qty, reason, ...(type === "IN" ? { expiresAt, lotCode: expiresAt ? lotCode : "" } : { lotId: lot?.id }) })
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message ?? "Movimiento registrado")
      setOpen(false)
      reset()
    })
  }

  return (
    <>
      {compact ? (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          {label ?? "Mover stock"}
        </Button>
      ) : (
        <Button size="lg" className="h-10 px-4" onClick={() => setOpen(true)}>
          <Plus />
          Registrar movimiento
        </Button>
      )}
      <AppModal open={open} onOpenChange={setOpen} title="Movimiento de inventario">
        <form ref={formRef} onSubmit={submit} className="grid gap-5">
          <Field label="¿Qué tipo de movimiento?">
            <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={type === t.value}
                  disabled={t.value === "WASTE" && !allowWaste}
                  title={t.value === "WASTE" && !allowWaste ? "Merma y vencidos es parte del plan Pro" : undefined}
                  onClick={() => {
                    setType(t.value)
                    if (t.value === "WASTE" && !reason) setReason(WASTE_REASONS[0])
                    if (t.value !== "WASTE" && WASTE_REASONS.includes(reason)) setReason("")
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border bg-card px-2 py-3 text-center text-sm font-medium transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50",
                    type === t.value && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
                  )}
                >
                  <t.icon className="size-4" />
                  {t.label}
                  <span className="text-[11px] font-normal text-muted-foreground">{t.value === "WASTE" && !allowWaste ? "Plan Pro" : t.help}</span>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Producto">
            <div className="flex gap-2">
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger className="h-10 w-full min-w-0 flex-1">
                <SelectValue placeholder="Elige un producto" />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-72">
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.trackStock ? ` · ${p.saleUnit && p.saleUnit !== "u" ? formatQuantity(p.stock, p.saleUnit) : formatNumber(p.stock)} en stock` : " · sin control de stock"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ScanButton
              size="icon"
              label="Escanear producto"
              onResult={(code) => {
                const found = findByCode(products, code)
                if (found) {
                  setProductId(found.id)
                  toast.success(found.name)
                } else toast.error(`No hay un producto con el código ${code}. Agrégalo en Productos con ese código.`)
              }}
            />
            </div>
          </Field>
          {type === "WASTE" ? (
            <Field label="¿Por qué?">
              <div className="flex flex-wrap gap-2">
                {WASTE_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={reason === r}
                    onClick={() => setReason(r)}
                    className={cn(
                      "rounded-full border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary/50",
                      reason === r && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </Field>
          ) : null}
          {lots.length ? (
            <Field label="¿De cuál sale?">
              <div role="radiogroup" aria-label="De qué lote sale" className="grid gap-2">
                {[...lots, null].map((l) => (
                  <button
                    key={l?.id ?? "auto"}
                    type="button"
                    role="radio"
                    aria-checked={(lot?.id ?? "") === (l?.id ?? "")}
                    onClick={() => setLotId(l?.id ?? "")}
                    className={cn("rounded-lg border bg-card px-3 py-2 text-left text-sm hover:border-primary/50", (lot?.id ?? "") === (l?.id ?? "") && "border-primary bg-accent text-accent-foreground ring-1 ring-primary")}
                  >
                    {l ? `Vence el ${l.date.split("-").reverse().join("-")}${l.code ? `, lote ${l.code}` : ""}: quedan ${stockText(l.remaining)}` : "No sé: descontar en el orden normal"}
                  </button>
                ))}
              </div>
            </Field>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Field label={type === "ADJUSTMENT" ? (allowsDecimals(product?.saleUnit) ? "¿Cuánto contaste?" : "¿Cuántas unidades contaste?") : "Cantidad"} htmlFor="mv-qty">
              <div className="relative">
                <Input
                  id="mv-qty"
                  inputMode={allowsDecimals(product?.saleUnit) ? "decimal" : "numeric"}
                  value={quantity}
                  onChange={(e) => setQuantity(allowsDecimals(product?.saleUnit) ? e.target.value.replace(/[^\d,.]/g, "").replace(".", ",") : e.target.value.replace(/\D/g, ""))}
                  className="tabular h-10 pr-9"
                  placeholder={allowsDecimals(product?.saleUnit) ? SALE_UNIT_INFO[saleUnitOf(product?.saleUnit)].example : "0"}
                />
                {allowsDecimals(product?.saleUnit) ? (
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{SALE_UNIT_INFO[saleUnitOf(product?.saleUnit)].short}</span>
                ) : null}
              </div>
            </Field>
            <Field label="Motivo" htmlFor="mv-reason" optional>
              <Input id="mv-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} className="h-10" />
            </Field>
          </div>
          {type === "IN" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vence el" htmlFor="mv-exp" optional>
                <Input id="mv-exp" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="h-10" />
              </Field>
              {expiresAt ? (
                <Field label="N° de lote" htmlFor="mv-lot" optional>
                  <Input id="mv-lot" value={lotCode} onChange={(e) => setLotCode(e.target.value)} maxLength={40} className="h-10" />
                </Field>
              ) : null}
            </div>
          ) : null}
          {product && quantity !== "" && result !== null ? (
            <p
              className={cn(
                "rounded-xl bg-muted px-4 py-3 text-sm",
                result < 0 && "bg-danger/10 text-danger",
              )}
            >
              {result < 0
                ? `No alcanza: solo tienes ${stockText(product.stock)}.`
                : `Stock de ${product.name}: pasa de ${stockText(product.trackStock ? product.stock : 0)} a ${stockText(result)}`}
            </p>
          ) : null}
          {product && !product.trackStock ? (
            <p className="text-xs text-muted-foreground">Al registrar este movimiento se activará el control de stock del producto.</p>
          ) : null}
          <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Guardar movimiento
          </Button>
        </form>
      </AppModal>
    </>
  )
}
