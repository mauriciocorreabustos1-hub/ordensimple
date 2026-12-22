"use client"

import { LOW_MARGIN } from "@/lib/radar"
import * as React from "react"
import { useRouter } from "next/navigation"
import { Loader2, Search } from "lucide-react"
import { toast } from "sonner"
import { MoneyInput } from "@/components/app/money-input"
import { QuantityInput } from "@/components/app/quantity-input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { byPercent, priceFromMargin, ROUNDINGS, roundPrice, type Rounding } from "@/lib/bulk-edit"
import { formatMoney, formatPercent, getCurrency } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { bulkUpdateProducts } from "@/server/actions/bulk-products"

export type BulkProduct = { id: string; name: string; categoryName: string; cost: number; price: number; minStock: number; active: boolean; saleUnit: string; trackStock: boolean; /** Su costo se suma solo. */ combo: boolean }
type Draft = Partial<Pick<BulkProduct, "cost" | "price" | "minStock" | "categoryName" | "active">>

const ALL = "todas"
const NONE = "sin-categoria"
const PAGE = 60

const OPERATIONS = [
  { value: "price-up", label: "Subir el precio" },
  { value: "price-down", label: "Bajar el precio" },
  { value: "margin", label: "Precio según margen" },
  { value: "cost-up", label: "Subir el costo" },
  { value: "category", label: "Cambiar la categoría" },
  { value: "min", label: "Cambiar el stock mínimo" },
  { value: "on", label: "Activar" },
  { value: "off", label: "Desactivar" },
] as const
type Operation = (typeof OPERATIONS)[number]["value"]
const isPercent = (o: Operation) => o === "price-up" || o === "price-down" || o === "margin" || o === "cost-up"

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

/** Editar varios productos en una tabla. Nada se guarda hasta tocar Guardar. */
export function BulkEditor({ products, currency }: { products: BulkProduct[]; currency: string }) {
  const router = useRouter()
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({})
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set())
  const [text, setText] = React.useState("")
  const [category, setCategory] = React.useState(ALL)
  const [shown, setShown] = React.useState(PAGE)
  const [pending, startTransition] = React.useTransition()

  const byId = React.useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const categories = React.useMemo(() => [...new Set(products.map((p) => p.categoryName).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [products])
  const filtered = React.useMemo(() => {
    const words = plain(text).split(/\s+/).filter(Boolean)
    return products.filter((p) => (category === ALL || (category === NONE ? !p.categoryName : p.categoryName === category)) && words.every((w) => plain(p.name).includes(w)))
  }, [products, text, category])
  const changed = Object.keys(drafts).filter((id) => byId.has(id))
  const allSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id))

  // Aviso del navegador si cierra la pestaña con cambios sin guardar.
  const dirty = changed.length > 0
  React.useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  /** Junta el cambio con lo que ya había y olvida lo que volvió a su valor original. */
  const merge = React.useCallback((all: Record<string, Draft>, p: BulkProduct, patch: Draft) => {
    const next: Draft = { ...all[p.id], ...patch }
    for (const k of Object.keys(next) as (keyof Draft)[]) if (next[k] === p[k]) delete next[k]
    const copy = { ...all }
    if (Object.keys(next).length) copy[p.id] = next
    else delete copy[p.id]
    return copy
  }, [])
  const edit = React.useCallback((p: BulkProduct, patch: Draft) => setDrafts((d) => merge(d, p, patch)), [merge])
  const toggle = React.useCallback(
    (id: string) =>
      setSelected((s) => {
        const next = new Set(s)
        if (!next.delete(id)) next.add(id)
        return next
      }),
    [],
  )

  function apply(change: (current: BulkProduct) => Draft | null) {
    let skipped = 0
    let next = drafts
    for (const id of selected) {
      const p = byId.get(id)
      if (!p) continue
      const patch = change({ ...p, ...drafts[id] })
      if (patch) next = merge(next, p, patch)
      else skipped++
    }
    setDrafts(next)
    const done = selected.size - skipped
    if (done) toast.success(`${done === 1 ? "1 producto cambiado" : `${done} productos cambiados`} en la tabla. Revisa y guarda.`)
    if (skipped) toast.info(`${skipped === 1 ? "1 producto quedó" : `${skipped} productos quedaron`} igual: no se le puede hacer ese cambio.`)
  }

  function save() {
    const zero = changed.map((id) => byId.get(id)!).find((p) => drafts[p.id].price === 0)
    if (zero) return void toast.error(`“${zero.name}” no puede quedar sin precio.`)
    startTransition(async () => {
      const r = await bulkUpdateProducts(changed.map((id) => ({ id, was: { cost: byId.get(id)!.cost, price: byId.get(id)!.price }, ...drafts[id] })))
      if (!r.ok) return void toast.error(r.message)
      toast.success(r.message)
      setDrafts({})
      setSelected(new Set())
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setShown(PAGE)
            }}
            placeholder="Filtrar por nombre"
            aria-label="Filtrar por nombre"
            className="h-10 pl-9"
          />
        </div>
        <Select
          value={category}
          onValueChange={(v) => {
            setCategory(v)
            setShown(PAGE)
          }}
        >
          <SelectTrigger className="data-[size=default]:h-10 w-full sm:w-56" aria-label="Filtrar por categoría">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={ALL}>Todas las categorías</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
            <SelectItem value={NONE}>Sin categoría</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Toolbar count={selected.size} categories={categories} currency={currency} onApply={apply} />

      <datalist id="bulk-categories">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-3 border-b px-3 py-2.5 text-xs font-medium text-muted-foreground sm:px-4">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
            <Checkbox
              checked={allSelected ? true : filtered.some((p) => selected.has(p.id)) ? "indeterminate" : false}
              onCheckedChange={() =>
                setSelected((s) => {
                  const next = new Set(s)
                  for (const p of filtered) {
                    if (allSelected) next.delete(p.id)
                    else next.add(p.id)
                  }
                  return next
                })
              }
            />
            {allSelected ? "Quitar selección" : `Elegir ${filtered.length === products.length ? "todos" : `los ${filtered.length} filtrados`}`}
          </label>
          <div className={cn("hidden lg:grid", COLUMNS)}>
            <span>Categoría</span>
            <span>Costo</span>
            <span>Precio</span>
            <span>Stock mínimo</span>
            <span>Activo</span>
          </div>
        </div>
        <ul className="divide-y">
          {filtered.slice(0, shown).map((p) => (
            <Row key={p.id} product={p} draft={drafts[p.id]} selected={selected.has(p.id)} currency={currency} onEdit={edit} onToggle={toggle} />
          ))}
        </ul>
        {filtered.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No hay productos con ese filtro.</p> : null}
      </div>
      {filtered.length > shown ? (
        <Button variant="outline" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
          Mostrar más ({filtered.length - shown})
        </Button>
      ) : null}

      {dirty ? (
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background p-3 shadow-lg lg:bottom-4" role="region" aria-label="Cambios sin guardar">
          <p className="text-sm font-medium">{changed.length === 1 ? "1 producto con cambios" : `${changed.length} productos con cambios`}</p>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => window.confirm("¿Descartar todos los cambios?") && setDrafts({})}>
              Descartar
            </Button>
            <Button disabled={pending} onClick={save}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Guardar cambios
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

const COLUMNS = "grid-cols-[9rem_7.5rem_7.5rem_6.5rem_3rem] gap-3"

/** Una fila. Con memo: al escribir en una no se dibujan de nuevo las demás. */
const Row = React.memo(function Row({ product: p, draft, selected, currency, onEdit, onToggle }: { product: BulkProduct; draft?: Draft; selected: boolean; currency: string; onEdit: (p: BulkProduct, patch: Draft) => void; onToggle: (id: string) => void }) {
  const v = { ...p, ...draft }
  const before = (key: "cost" | "price") => (draft?.[key] !== undefined ? <span className="block pt-0.5 text-xs text-muted-foreground">Antes {formatMoney(p[key], currency)}</span> : null)
  const loses = v.cost > 0 && v.price <= v.cost
  const thin = !loses && v.cost > 0 && v.price > 0 && (v.price - v.cost) / v.price < LOW_MARGIN
  const label = (t: string) => <span className="block pb-1 text-xs text-muted-foreground lg:hidden">{t}</span>
  return (
    <li className={cn("flex flex-col gap-3 px-3 py-3 sm:px-4 lg:flex-row lg:items-start", draft && "bg-accent/40")}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 lg:pt-2.5">
        <Checkbox checked={selected} onCheckedChange={() => onToggle(p.id)} className="mt-0.5" />
        <span className="min-w-0">
          <span className={cn("block text-sm font-medium", !v.active && "text-muted-foreground")}>{p.name}</span>
          <span className={cn("block text-xs", loses ? "font-medium text-danger" : thin ? "font-medium text-warning" : "text-muted-foreground")}>
            {loses ? "A ese precio no ganas" : v.cost > 0 && v.price > 0 ? `Margen ${formatPercent((v.price - v.cost) / v.price, 0)}${thin ? ", bajo" : ""}` : "Sin costo anotado"}
          </span>
        </span>
      </label>
      <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr_3rem]", "lg:grid-cols-[9rem_7.5rem_7.5rem_6.5rem_3rem]")}>
        <div className="max-sm:order-1">
          {label("Categoría")}
          <Input list="bulk-categories" value={v.categoryName} onChange={(e) => onEdit(p, { categoryName: e.target.value })} maxLength={40} aria-label={`Categoría de ${p.name}`} className="h-10" />
        </div>
        <div>
          {label("Costo")}
          {p.combo ? (
            <p className="tabular py-2.5 text-sm text-muted-foreground" title="El costo de un combo es la suma de lo que trae">
              {formatMoney(p.cost, currency)}
            </p>
          ) : (
            <MoneyInput value={v.cost} onValueChange={(cost) => onEdit(p, { cost })} currency={currency} aria-label={`Costo de ${p.name}`} />
          )}
          {before("cost")}
        </div>
        <div>
          {label("Precio")}
          <MoneyInput value={v.price} onValueChange={(price) => onEdit(p, { price })} currency={currency} aria-label={`Precio de ${p.name}`} aria-invalid={v.price === 0 || undefined} />
          {before("price")}
        </div>
        <div className="max-sm:order-2">
          {label("Stock mínimo")}
          {p.trackStock ? (
            <QuantityInput placeholder="0" unit={p.saleUnit} value={v.minStock} onValueChange={(minStock) => onEdit(p, { minStock })} aria-label={`Stock mínimo de ${p.name}`} />
          ) : (
            <p className="py-2.5 text-sm text-muted-foreground">Sin control</p>
          )}
        </div>
        <div className="flex items-center gap-2 max-sm:order-3 max-sm:col-span-2 sm:block lg:pt-2">
          <span className="text-xs text-muted-foreground sm:block sm:pb-2 lg:hidden">Activo</span>
          <Switch checked={v.active} onCheckedChange={(active) => onEdit(p, { active })} aria-label={`${p.name} activo`} />
        </div>
      </div>
    </li>
  )
})

/** Cambiar de una vez los productos elegidos. */
function Toolbar({ count, categories, currency, onApply }: { count: number; categories: string[]; currency: string; onApply: (change: (current: BulkProduct) => Draft | null) => void }) {
  const [op, setOp] = React.useState<Operation>("price-up")
  const [value, setValue] = React.useState("")
  const [rounding, setRounding] = React.useState<Rounding>("none")
  // El redondeo está pensado en pesos: en monedas con centavos no se ofrece.
  const canRound = getCurrency(currency).decimals === 0 && (op === "price-up" || op === "price-down" || op === "margin")
  const needsValue = op !== "on" && op !== "off"

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const n = Number(value.replace(",", "."))
    if (needsValue && op !== "category" && (!value.trim() || !Number.isFinite(n) || n < 0)) return void toast.error("Escribe un número.")
    if (isPercent(op) && (n <= 0 || ((op === "margin" || op === "price-down") && n >= 100) || n > 1000)) return void toast.error("Revisa el porcentaje.")
    if (op === "category" && !value.trim()) return void toast.error("Escribe la categoría.")
    const round = (x: number) => roundPrice(x, canRound ? rounding : "none")
    onApply((p) => {
      switch (op) {
        case "price-up":
          return { price: round(byPercent(p.price, n)) }
        case "price-down":
          return { price: round(byPercent(p.price, -n)) }
        case "margin": {
          const price = priceFromMargin(p.cost, n)
          return price === null ? null : { price: round(price) }
        }
        case "cost-up":
          return p.combo || p.cost <= 0 ? null : { cost: byPercent(p.cost, n) }
        case "category":
          return { categoryName: value.trim().slice(0, 40) }
        case "min":
          return p.trackStock ? { minStock: p.saleUnit === "u" ? Math.round(n) : n } : null
        case "on":
          return { active: true }
        case "off":
          return { active: false }
      }
    })
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-dashed p-3">
      <p className="text-sm font-medium">{count === 0 ? "Elige productos en la lista para cambiarlos juntos" : count === 1 ? "Con el producto elegido" : `Con los ${count} productos elegidos`}</p>
      <fieldset disabled={count === 0} className="mt-2 flex flex-wrap gap-2 disabled:opacity-60">
        <Select
          value={op}
          disabled={count === 0}
          onValueChange={(v) => {
            setOp(v as Operation)
            setValue("")
          }}
        >
          <SelectTrigger className="data-[size=default]:h-10 w-full sm:w-52" aria-label="Qué cambiar">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {OPERATIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {needsValue ? (
          <div className="relative w-32 max-sm:flex-1">
            <Input
              value={value}
              onChange={(e) => setValue(op === "category" ? e.target.value : e.target.value.replace(/[^\d,.]/g, ""))}
              inputMode={op === "category" ? "text" : "decimal"}
              list={op === "category" && categories.length ? "bulk-categories" : undefined}
              maxLength={40}
              placeholder={op === "category" ? "Categoría" : op === "min" ? "Ej: 5" : "Ej: 10"}
              aria-label={op === "category" ? "Categoría nueva" : op === "min" ? "Stock mínimo nuevo" : "Porcentaje"}
              className="h-10 pr-7"
            />
            {isPercent(op) ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span> : null}
          </div>
        ) : null}
        {canRound ? (
          <Select value={rounding} disabled={count === 0} onValueChange={(v) => setRounding(v as Rounding)}>
            <SelectTrigger className="data-[size=default]:h-10 w-44 max-sm:flex-1" aria-label="Redondeo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {ROUNDINGS.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Button type="submit" variant="secondary" className="h-10 max-sm:w-full">
          Aplicar en la tabla
        </Button>
      </fieldset>
    </form>
  )
}
