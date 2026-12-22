"use client"

import { SALE_UNIT_INFO, SALE_UNITS, type SaleUnit } from "@/lib/units"
import { QuantityInput } from "@/components/app/quantity-input"
import { cn } from "@/lib/utils"
import * as React from "react"
import { Loader2, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Field } from "@/components/app/field"
import { Textarea } from "@/components/ui/textarea"
import { ScanButton } from "@/components/app/barcode-scanner"
import { MoneyInput } from "@/components/app/money-input"
import { Explainer } from "@/components/app/explainer"
import { useSalesVat } from "@/components/app/quick-actions"
import { marginRatio } from "@/lib/calculations"
import { formatMoney, formatPercent, referenceAmount } from "@/lib/currency"
import type { ProductInput } from "@/lib/validations"
import { createProduct, updateProduct } from "@/server/actions/products"
import type { PickProduct } from "@/components/app/product-picker"
import { ProductGallery } from "@/components/products/product-gallery"
import { AddonsEditor, cleanAddons } from "@/components/products/product-addons"
import type { AddonGroup } from "@/lib/addons"
import { checkDigitProblem, cleanCode, codeKey } from "@/lib/barcodes"
import { ComboEditor, PriceHistory, VariantEditor, type ComboLine, type PriceHistoryRow, type VariantLine } from "@/components/products/product-extras"

/** Lo que solo algunos productos tienen: combo, variante e historial. */
export type ProductExtras = {
  combo?: { productId: string; quantity: number }[]
  variantName?: string | null
  history?: PriceHistoryRow[]
  gallery?: string[]
  addons?: AddonGroup[]
  /** Otros productos con agregados, para copiarlos. */
  addonSources?: { id: string; name: string; addons: AddonGroup[] }[]
}

export type ProductFormValues = {
  name: string
  /** Todos sus códigos de barras: el primero es el principal. */
  codes: string[]
  categoryName: string
  /** Descripción para la tienda online. */
  description: string
  /** Usos y beneficios para la ficha de la tienda (opcionales, un punto por línea). */
  uses: string
  benefits: string
  cost: number
  price: number
  /** Precio por mayor (0: no tiene) y desde qué cantidad se cobra solo (0: solo a clientes mayoristas). */
  wholesalePrice: number
  wholesaleMin: number
  /** Por unidad ("u"), por kilo ("kg"), por litro ("l") o por metro ("m"). */
  saleUnit: SaleUnit
  stock: number
  minStock: number
  trackStock: boolean
  active: boolean
  /** Próximo vencimiento "AAAA-MM-DD" o "". */
  expiresAt: string
  /** Tiene lotes: el vencimiento se maneja en Inventario. */
  hasLots?: boolean
}

export const EMPTY_PRODUCT: ProductFormValues = {
  name: "",
  codes: [],
  categoryName: "",
  description: "",
  uses: "",
  benefits: "",
  cost: 0,
  price: 0,
  wholesalePrice: 0,
  wholesaleMin: 0,
  saleUnit: "u",
  stock: 0,
  minStock: 0,
  trackStock: true,
  active: true,
  expiresAt: "",
}

export function ProductForm({
  productId,
  initial,
  currency,
  categories,
  products = [],
  extras = {},
  onDone,
}: {
  productId?: string
  initial: ProductFormValues
  currency: string
  categories: string[]
  /** Para armar combos (sin otros combos). */
  products?: PickProduct[]
  extras?: ProductExtras
  onDone?: () => void
}) {
  const [v, setV] = React.useState(initial)
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({})
  // Usos y beneficios son opcionales: se muestran solo si ya tienen algo o si se piden.
  const [showExtras, setShowExtras] = React.useState(Boolean(initial.uses || initial.benefits))
  const [showWholesale, setShowWholesale] = React.useState(Boolean(initial.wholesalePrice))
  const [pending, startTransition] = React.useTransition()
  const set = <K extends keyof ProductFormValues>(k: K, value: ProductFormValues[K]) => setV((s) => ({ ...s, [k]: value }))
  const per = SALE_UNIT_INFO[v.saleUnit].per
  // Al pasar a "por unidad", el stock vuelve a enteros.
  const setUnit = (u: SaleUnit) =>
    setV((s) => ({ ...s, saleUnit: u, ...(u === "u" ? { stock: Math.round(s.stock), minStock: Math.round(s.minStock), wholesaleMin: Math.round(s.wholesaleMin) } : {}) }))
  // Simple, con variantes o combo. Al editar solo se puede cambiar lo que ya es.
  const wasCombo = Boolean(extras.combo?.length)
  const [kind, setKind] = React.useState<"simple" | "variants" | "combo">(wasCombo ? "combo" : "simple")
  const [combo, setCombo] = React.useState<ComboLine[]>(() => (extras.combo ?? []).map((c, key) => ({ ...c, key })))
  const [variants, setVariants] = React.useState<VariantLine[]>([])
  const [applyToVariants, setApplyToVariants] = React.useState(false)
  const [addons, setAddons] = React.useState<AddonGroup[]>(extras.addons ?? [])
  const pickable = products.filter((p) => p.id !== productId)
  const comboCost = Math.round(combo.reduce((s, c) => s + (products.find((p) => p.id === c.productId)?.cost ?? 0) * c.quantity, 0))
  const cost = kind === "combo" ? comboCost : v.cost
  function changeKind(next: typeof kind) {
    setKind(next)
    if (next === "combo") setUnit("u")
    if (next === "combo" && !combo.length) setCombo([{ key: 0, productId: "", quantity: 1 }, { key: 1, productId: "", quantity: 1 }])
    if (next === "variants" && !variants.length) setVariants([{ key: 0, name: "", stock: 0 }, { key: 1, name: "", stock: 0 }])
  }
  const [newCode, setNewCode] = React.useState("")

  /** Agrega un código a la lista (escaneado, escrito o desde un lector USB que termina con Enter). */
  function addCode(raw: string) {
    const code = cleanCode(raw)
    if (!code) return
    if (v.codes.some((c) => codeKey(c) === codeKey(code))) {
      toast.info("Ese código ya está agregado")
    } else {
      set("codes", [...v.codes, code])
      // Se agrega igual (puede ser un código propio del negocio), pero se avisa si parece mal escrito.
      const typo = checkDigitProblem(code)
      if (typo) toast.warning(typo)
    }
    setNewCode("")
  }
  const money = (n: number) => formatMoney(n, currency)

  // Si el negocio cobra IVA, los precios y costos van con IVA incluido (así se calcula el F29).
  // Lo que de verdad ganas es sin IVA: el IVA de la venta se paga al SII (descontando el de la compra).
  const vat = useSalesVat()
  const rate = vat?.rate ? vat.rate : 0
  const profit = Math.round((v.price - cost) / (1 + rate))
  const margin = marginRatio(v.price, cost)
  const net = Math.round(v.price / (1 + rate))
  const [vatAdded, setVatAdded] = React.useState(false)
  const ref = referenceAmount(currency)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (v.name.trim().length < 2) errs.name = "Escribe el nombre"
    if (v.price <= 0) errs.price = "Ingresa el precio de venta"
    if (v.wholesalePrice && v.wholesalePrice >= v.price) errs.wholesalePrice = "Tiene que ser menor que el precio normal"
    setErrors(errs)
    if (Object.keys(errs).length) return
    const parts = combo.filter((c) => c.productId || c.quantity > 0)
    if (kind === "combo" && (!parts.length || parts.some((c) => !c.productId || c.quantity <= 0))) return void toast.error("Elige de la lista cada producto del combo y su cantidad")
    const named = variants.filter((x) => x.name.trim())
    if (kind === "variants" && !named.length) return void toast.error("Escribe el nombre de cada variante")
    // Lo que quedó escrito sin tocar "Agregar" también se guarda.
    const codes = newCode.trim() && !v.codes.includes(newCode.trim()) ? [...v.codes, newCode.trim()] : v.codes
    const cleanedAddons = cleanAddons(addons)
    if (typeof cleanedAddons === "string") return void toast.error(cleanedAddons)
    const input: ProductInput = {
      ...v,
      codes,
      sku: codes[0],
      ...(kind === "combo" || wasCombo ? { combo: kind === "combo" ? parts.map(({ productId, quantity }) => ({ productId, quantity })) : [] } : {}),
      ...(kind === "variants" ? { variants: named.map(({ name, stock }) => ({ name, stock })) } : {}),
      ...(applyToVariants ? { applyToVariants } : {}),
      ...(cleanedAddons.length || extras.addons?.length ? { addons: cleanedAddons } : {}),
    }
    startTransition(async () => {
      const result = productId ? await updateProduct(productId, input) : await createProduct(input)
      if (!result.ok) {
        toast.error(result.message)
        if (result.fieldErrors) {
          setErrors(Object.fromEntries(Object.entries(result.fieldErrors).map(([k, m]) => [k, m?.[0]])))
        }
        return
      }
      toast.success(result.message ?? "Guardado")
      onDone?.()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Nombre" htmlFor="p-name" error={errors.name}>
        <Input id="p-name" value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Ej: Coca-Cola 1.5L" className="h-10" maxLength={100} autoFocus />
      </Field>
      {!productId || wasCombo ? (
        <div role="radiogroup" aria-label="Tipo de producto" className="grid grid-cols-3 gap-2">
          {(
            [
              { value: "simple", label: "Simple" },
              ...(productId ? [] : [{ value: "variants", label: "Con variantes" }]),
              { value: "combo", label: "Combo" },
            ] as { value: typeof kind; label: string }[]
          ).map((k) => (
            <button
              key={k.value}
              type="button"
              role="radio"
              aria-checked={kind === k.value}
              onClick={() => changeKind(k.value)}
              className={cn(
                "h-10 rounded-lg border px-2 text-sm font-medium transition-colors hover:border-primary/50",
                kind === k.value && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
      ) : null}
      {kind === "combo" ? <ComboEditor lines={combo} onChange={setCombo} products={pickable} currency={currency} /> : null}
      {kind === "variants" ? <VariantEditor lines={variants} onChange={setVariants} unit={v.saleUnit} trackStock={v.trackStock} /> : null}
      <div className="grid gap-3">
        <Field label="Categoría" htmlFor="p-cat" optional>
          <Input id="p-cat" list="product-categories" value={v.categoryName} onChange={(e) => set("categoryName", e.target.value)} placeholder="Ej: Bebidas" className="h-10" maxLength={40} />
          <datalist id="product-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Descripción" htmlFor="p-desc" optional hint="Se muestra en tu tienda online: medidas, materiales, sabores o lo que el cliente quiera saber." error={errors.description}>
        <Textarea
          id="p-desc"
          value={v.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="Ej: 100% algodón, 1,50 m de ancho. Ideal para poleras y sábanas."
          rows={3}
          maxLength={500}
          className="resize-y"
        />
      </Field>
      {showExtras ? (
        <div className="grid gap-3 rounded-xl border border-dashed p-3 sm:grid-cols-2">
          <Field label="Usos" htmlFor="p-uses" optional hint="Uno por línea. Se ven en la ficha del producto en tu tienda." error={errors.uses}>
            <Textarea
              id="p-uses"
              value={v.uses}
              onChange={(e) => set("uses", e.target.value)}
              placeholder={"Ej: Poleras y vestidos\nSábanas y fundas"}
              rows={3}
              maxLength={500}
              className="resize-y"
            />
          </Field>
          <Field label="Beneficios" htmlFor="p-benefits" optional hint="Uno por línea: lo que gana tu cliente al elegirlo." error={errors.benefits}>
            <Textarea
              id="p-benefits"
              value={v.benefits}
              onChange={(e) => set("benefits", e.target.value)}
              placeholder={"Ej: Fresca y suave\nNo se encoge al lavar"}
              rows={3}
              maxLength={500}
              className="resize-y"
            />
          </Field>
        </div>
      ) : (
        <button type="button" onClick={() => setShowExtras(true)} className="-mt-1 flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <Plus className="size-4" />
          Agregar usos y beneficios (opcional)
        </button>
      )}
      {kind === "variants" ? null : (
      <Field
        label="Códigos de barras"
        htmlFor="p-code"
        optional
        hint="Un producto puede tener varios códigos (otra presentación, otra planta o proveedor). Todos se venden al mismo precio."
      >
        <div className="space-y-2">
          {v.codes.length ? (
            <div className="flex flex-wrap gap-2">
              {v.codes.map((c, i) => (
                <span key={c} className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 py-1 pr-1 pl-3 font-mono text-xs">
                  {c}
                  {i === 0 && v.codes.length > 1 ? <span className="font-sans text-[10px] text-muted-foreground">principal</span> : null}
                  <button
                    type="button"
                    onClick={() => set("codes", v.codes.filter((x) => x !== c))}
                    className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`Quitar el código ${c}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="flex gap-2">
            <Input
              id="p-code"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  addCode(newCode)
                }
              }}
              placeholder="Escribe o escanea un código"
              className="h-10 font-mono"
              maxLength={40}
            />
            <Button type="button" variant="outline" className="h-10" onClick={() => addCode(newCode)} aria-label="Agregar código">
              <Plus />
              <span className="max-sm:hidden">Agregar</span>
            </Button>
            <ScanButton size="icon" label="Escanear código de barras" onResult={addCode} />
          </div>
        </div>
      </Field>
      )}
      {kind === "combo" ? null : (
      <Field label="¿Cómo lo vendes?" hint={v.saleUnit === "u" ? undefined : `El precio es por ${per} y al vender escribes cuánto: ${SALE_UNIT_INFO[v.saleUnit].example} ${SALE_UNIT_INFO[v.saleUnit].short}.`}>
        <div role="radiogroup" aria-label="Cómo se vende" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SALE_UNITS.map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={v.saleUnit === u}
              onClick={() => setUnit(u)}
              className={cn(
                "h-10 rounded-lg border px-2 text-sm font-medium transition-colors hover:border-primary/50",
                v.saleUnit === u && "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
              )}
            >
              {SALE_UNIT_INFO[u].label}
            </button>
          ))}
        </div>
      </Field>
      )}
      <div className={cn("grid gap-3", kind !== "combo" && "grid-cols-2")}>
        {kind === "combo" ? null : (
        <Field label="¿Cuánto te cuesta?" hint={rate ? `Lo que pagas al proveedor por ${per}, con ${vat!.label}.` : `Lo que pagas al proveedor por ${per}.`} error={errors.cost}>
          <MoneyInput value={v.cost} onValueChange={(n) => set("cost", n)} currency={currency} aria-label="Costo" />
        </Field>
        )}
        <Field label="¿A cuánto lo vendes?" hint={rate ? `Precio final al cliente por ${per}, con ${vat!.label} incluido.` : v.saleUnit === "u" ? undefined : `Precio por ${per}.`} error={errors.price}>
          <MoneyInput
            value={v.price}
            onValueChange={(n) => {
              set("price", n)
              setVatAdded(false)
            }}
            currency={currency}
            aria-label="Precio de venta"
          />
        </Field>
      </div>
      {rate && v.price > 0 ? (
        <div className="space-y-1 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <p>
            Precio con {vat!.label}: <span className="tabular font-medium text-foreground">{money(v.price)}</span> · neto{" "}
            <span className="tabular">{money(net)}</span> + {vat!.label} <span className="tabular">{money(v.price - net)}</span>
          </p>
          {vatAdded ? (
            <p className="text-emerald-700 dark:text-emerald-400">Listo: le sumamos el {vat!.label} al precio.</p>
          ) : (
            <p>
              ¿Escribiste el precio sin {vat!.label}?{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => {
                  set("price", Math.round(v.price * (1 + rate)))
                  setVatAdded(true)
                }}
              >
                Súmale el {vat!.label} ({Math.round(rate * 100)} %)
              </button>
            </p>
          )}
        </div>
      ) : null}

      {v.price > 0 ? (
        profit > 0 ? (
          <Explainer title={`Ganas ${money(profit)} por ${per} · margen ${formatPercent(margin, 0)}`}>
            Por cada {per} vendid{v.saleUnit === "u" ? "a" : "o"} ganas aproximadamente {money(profit)}
            {rate ? `, ya sin el ${vat!.label}, que se declara y paga cada mes` : ""}. El margen de {formatPercent(margin, 0)}{" "}
            significa que por cada {money(ref)} vendidos de este producto, unos {money(Math.round(ref * margin))} quedan
            antes de otros gastos.
          </Explainer>
        ) : (
          <p className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm">
            Con este precio no ganas nada: el producto te cuesta {profit === 0 ? "lo mismo que" : "más de lo que"} lo vendes.
          </p>
        )
      ) : null}

      {showWholesale ? (
        <div className="grid gap-3 rounded-xl border border-dashed p-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Precio por mayor" optional error={errors.wholesalePrice}>
              <MoneyInput value={v.wholesalePrice} onValueChange={(n) => set("wholesalePrice", n)} currency={currency} aria-label="Precio por mayor" />
            </Field>
            <Field label="Desde" htmlFor="p-wmin" optional>
              <QuantityInput key={`w-${v.saleUnit}`} id="p-wmin" unit={v.saleUnit} value={v.wholesaleMin} onValueChange={(n) => set("wholesaleMin", n)} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            Se cobra solo al llegar a esa cantidad, y siempre a los clientes que marques como mayoristas. Tu tienda online sigue con el precio normal.
          </p>
          {v.wholesalePrice > 0 && cost > 0 && v.wholesalePrice <= cost ? <p className="text-sm text-danger">A ese precio no ganas: te cuesta {money(cost)}.</p> : null}
        </div>
      ) : (
        <button type="button" onClick={() => setShowWholesale(true)} className="-mt-1 flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <Plus className="size-4" />
          Agregar precio por mayor (opcional)
        </button>
      )}

      {extras.variantName ? (
        <label htmlFor="p-all-variants" className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox id="p-all-variants" checked={applyToVariants} onCheckedChange={(c) => setApplyToVariants(c === true)} className="mt-0.5" />
          <span>
            Usar este costo y precio en todas sus variantes
            <span className="block text-xs text-muted-foreground">Esta es la variante “{extras.variantName}”. El stock de cada una no cambia.</span>
          </span>
        </label>
      ) : null}
      <AddonsEditor groups={addons} onChange={setAddons} currency={currency} sources={extras.addonSources?.filter((s) => s.id !== productId)} />
      {productId && extras.gallery ? <ProductGallery productId={productId} name={v.name} initial={extras.gallery} /> : null}
      {extras.history?.length ? <PriceHistory rows={extras.history} /> : null}

      {kind === "combo" ? (
        <p className="rounded-xl border p-3 text-sm text-muted-foreground">Un combo no lleva stock propio: al venderlo se descuenta el de cada producto que trae.</p>
      ) : (
      <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
        <div>
          <p className="text-sm font-medium">Controlar stock</p>
          <p className="text-xs text-muted-foreground">{v.saleUnit === "u" ? "Descontamos unidades cada vez que lo vendes." : `Descontamos los ${per}s que vendes.`}</p>
        </div>
        <Switch checked={v.trackStock} onCheckedChange={(c) => set("trackStock", c)} aria-label="Controlar stock" />
      </div>
      )}
      {v.trackStock && kind !== "combo" ? (
        <div className="grid grid-cols-2 gap-3">
          {kind === "variants" ? null : (
          <Field label="Stock actual" htmlFor="p-stock" error={errors.stock}>
            <QuantityInput key={`s-${v.saleUnit}`} id="p-stock" unit={v.saleUnit} value={v.stock} onValueChange={(n) => set("stock", n)} />
          </Field>
          )}
          <Field label="Avisarme si quedan menos de" htmlFor="p-min">
            <QuantityInput key={`m-${v.saleUnit}`} id="p-min" unit={v.saleUnit} value={v.minStock} onValueChange={(n) => set("minStock", n)} />
          </Field>
          <Field label="Próximo vencimiento" htmlFor="p-exp" optional hint={v.hasLots ? "Es el del lote que vence antes. Se cambia en Inventario." : "Te avisamos en Inventario cuando falten 7 días."}>
            <Input id="p-exp" type="date" disabled={v.hasLots} value={v.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} className="h-10" />
          </Field>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
        <div>
          <p className="text-sm font-medium">Producto activo</p>
          <p className="text-xs text-muted-foreground">Los inactivos no aparecen al registrar ventas.</p>
        </div>
        <Switch checked={v.active} onCheckedChange={(c) => set("active", c)} aria-label="Producto activo" />
      </div>
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {productId ? "Guardar cambios" : kind === "combo" ? "Crear combo" : kind === "variants" ? "Crear variantes" : "Crear producto"}
      </Button>
    </form>
  )
}
