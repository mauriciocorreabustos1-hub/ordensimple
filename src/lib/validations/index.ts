import { parseRut } from "@/lib/rut"
import { storeConfigSchema } from "@/lib/store-config"
import { SALE_UNITS } from "@/lib/units"
import { MAX_CARD_FEE } from "@/lib/card-fees"
import { RECIPE_UNITS } from "@/lib/recipes"
import { z } from "zod"
import { addonGroupsSchema } from "@/lib/addons"
import { scaleConfigSchema } from "@/lib/scale"
import { CURRENCY_CODES } from "@/lib/currency"
import { COUNTRIES } from "@/lib/constants"

// Mismos esquemas en el formulario (cliente) y en la Server Action (servidor).

const MAX_AMOUNT = 2_000_000_000

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : undefined))

export const money = z
  .number({ error: "Ingresa un monto" })
  .int("Monto inválido")
  .min(0, "No puede ser negativo")
  .max(MAX_AMOUNT, "Monto demasiado alto")

export const positiveMoney = money.refine((v) => v > 0, "Ingresa un monto mayor a 0")

export const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")

export const paymentMethod = z.enum(["CASH", "DEBIT", "CREDIT", "TRANSFER", "OTHER", "FIADO"])
/** Métodos con los que entra plata de verdad (para abonos de fiado). */
export const cashPaymentMethod = z.enum(["CASH", "DEBIT", "CREDIT", "TRANSFER", "OTHER"])

const FIADO_NEEDS_CUSTOMER = {
  path: ["customerName"],
  message: "Para fiar, escribe el nombre del cliente",
}

// ─── Autenticación ──────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.email("Ingresa un correo válido").trim().toLowerCase(),
  password: z.string().min(1, "Ingresa tu contraseña"),
})

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre").max(80),
  email: z.email("Ingresa un correo válido").trim().toLowerCase(),
  password: z.string().min(8, "Usa al menos 8 caracteres").max(128),
  marketingOptIn: z.boolean().default(false),
})

export const forgotPasswordSchema = z.object({
  email: z.email("Ingresa un correo válido").trim().toLowerCase(),
})

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, "Usa al menos 8 caracteres").max(128),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Las contraseñas no coinciden" })

// ─── Negocio ────────────────────────────────────────────────────────────────

const countryCode = z.enum(COUNTRIES.map((c) => c.code) as [string, ...string[]])
const currencyCode = z.enum(CURRENCY_CODES as [string, ...string[]])

export const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre de tu negocio").max(80),
  type: optionalText(200),
  country: countryCode.default("CL"),
  currency: currencyCode.default("CLP"),
  hasProducts: z.boolean().nullable().optional(),
  hasEmployees: z.boolean().nullable().optional(),
  managesInventory: z.boolean().nullable().optional(),
  monthlyRevenueRange: optionalText(60),
})
export type OnboardingInput = z.input<typeof onboardingSchema>

export const businessSettingsSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre de tu negocio").max(80),
  type: optionalText(200),
  country: countryCode,
  currency: currencyCode,
})
export type BusinessSettingsInput = z.input<typeof businessSettingsSchema>

export const preferencesSchema = z.object({
  easyMode: z.boolean().optional(),
  lowStockAlerts: z.boolean().optional(),
  expiryAlerts: z.boolean().optional(),
  fiadoReminders: z.boolean().optional(),
  bookingEnabled: z.boolean().optional(),
  /** Lunes a domingo: { open, close } en "HH:MM", o null si ese día no atiende. */
  bookingHours: z
    .array(
      z
        .object({ open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
        .refine((h) => h.open < h.close, "La hora de cierre debe ser después de la de apertura")
        .nullable(),
    )
    .length(7)
    .optional(),
  bookingSlotMin: z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30), z.literal(45), z.literal(60), z.literal(90), z.literal(120)]).optional(),
  bookingMinNoticeMin: z.number().int().min(0).max(2880).optional(),
  bookingMaxDays: z.number().int().min(1).max(90).optional(),
  fiadoDays: z.number().int().min(1).max(120).optional(),
  noSalesReminder: z.boolean().optional(),
  weeklySummary: z.boolean().optional(),
  dailySummary: z.boolean().optional(),
  paymentReminders: z.boolean().optional(),
  paymentReminderDays: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7)]).optional(),
  monthlyReport: z.boolean().optional(),
  chargesVat: z.boolean().optional(),
  vatDueDay: z.number().int().min(1).max(28).optional(),
  ppmRate: z.number().min(0).max(0.05).optional(),
  cardFeeDebit: z.number().min(0).max(MAX_CARD_FEE, `Máximo ${MAX_CARD_FEE} %`).optional(),
  cardFeeCredit: z.number().min(0).max(MAX_CARD_FEE, `Máximo ${MAX_CARD_FEE} %`).optional(),
  tableCount: z.number().int().min(0).max(200).optional(),
  employeesProductsOnly: z.boolean().optional(),
  tableExtras: z.array(z.string().trim().min(1).max(30, "Máximo 30 caracteres")).max(30, "Máximo 30 lugares").optional(),
  scannerEnabled: z.boolean().optional(),
  scaleBarcode: scaleConfigSchema
    .refine((c) => 12 - c.prefix.length - c.codeLength >= 4, "Con ese prefijo y ese largo no queda espacio para el peso o el precio")
    .nullable()
    .optional(),
})
export type PreferencesInput = z.input<typeof preferencesSchema>

export const categoryNameSchema = z.object({
  name: z.string().trim().min(2, "Escribe un nombre").max(40),
})

// ─── Ventas ─────────────────────────────────────────────────────────────────

/** Cantidad con hasta 3 decimales (gramos): en productos por unidad, el servidor exige enteros. */
const amountQuantity = z
  .number()
  .positive("La cantidad debe ser mayor a 0")
  .max(100_000)
  .refine((q) => Math.abs(Math.round(q * 1000) - q * 1000) < 1e-6, "Usa hasta 3 decimales")

export const saleItemSchema = z.object({
  productId: z.string().optional(),
  description: z.string().trim().min(1, "Escribe qué vendiste").max(120),
  quantity: amountQuantity,
  unitPrice: positiveMoney,
})

/** Pago dividido: lo que se pagó con otro medio (el resto va con paymentMethod). Si no viene al editar, se conserva. */
const splitField = z.array(z.object({ method: paymentMethod, amount: positiveMoney })).max(2, "Un pago se divide en hasta 3 partes").optional()

/** Descuento sobre el total: si lo pide un empleado, debe venir aprobado (discountRequestId). */
const discountFields = {
  discount: money.optional(),
  discountReason: optionalText(80),
  discountRequestId: z.string().min(1).max(64).optional(),
}

export const saleSchema = z
  .object({
    ...discountFields,
    items: z.array(saleItemSchema).min(1, "Agrega al menos un producto o servicio").max(50),
    date: dateKey,
    paymentMethod,
    split: splitField,
    customerName: optionalText(80),
    note: optionalText(200),
    /** Para ventas guardadas sin internet: evita duplicarlas al reintentar y conserva la hora real. */
    clientId: z.string().regex(/^[\w-]{8,64}$/).optional(),
    soldAt: z.iso.datetime().optional(),
  })
  .refine((d) => d.paymentMethod !== "FIADO" || Boolean(d.customerName), FIADO_NEEDS_CUSTOMER)
export type SaleInput = z.input<typeof saleSchema>

export const quickSaleSchema = z
  .object({
    amount: positiveMoney,
    date: dateKey,
    paymentMethod,
    split: splitField,
    customerName: optionalText(80),
    note: optionalText(200),
    /** Para ventas guardadas sin internet: evita duplicarlas al reintentar y conserva la hora real. */
    clientId: z.string().regex(/^[\w-]{8,64}$/).optional(),
    soldAt: z.iso.datetime().optional(),
  })
  .refine((d) => d.paymentMethod !== "FIADO" || Boolean(d.customerName), FIADO_NEEDS_CUSTOMER)
export type QuickSaleInput = z.input<typeof quickSaleSchema>

// ─── Gastos ─────────────────────────────────────────────────────────────────

export const expenseSchema = z.object({
  description: z.string().trim().min(2, "Describe el gasto").max(120),
  categoryId: z.string().optional(),
  amount: positiveMoney,
  date: dateKey,
  supplierName: optionalText(80),
  hasInvoice: z.boolean().optional(),
  /** Impuestos específicos de la factura (ILA, combustibles…), aparte del IVA. */
  specificTax: money.optional(),
  /** Boleta de honorarios: el negocio retiene el impuesto y lo paga en el F29. */
  withholds: z.boolean().optional(),
  /** Confirma un gasto fijo: cuál y de qué mes ("AAAA-MM"). */
  fixed: z.object({ id: z.string().min(1).max(64), month: z.string().regex(/^\d{4}-\d{2}$/) }).optional(),
})
export type ExpenseInput = z.input<typeof expenseSchema>

/** Gasto que se repite cada mes. `includeThisMonth`: al crearlo, si parte este mes o el próximo. */
export const fixedExpenseSchema = z.object({
  description: z.string().trim().min(2, "Describe el gasto").max(120),
  categoryId: z.string().max(64).optional(),
  amount: positiveMoney,
  day: z.number().int().min(1, "Elige un día del 1 al 31").max(31, "Elige un día del 1 al 31"),
  automatic: z.boolean(),
  supplierName: optionalText(80),
  hasInvoice: z.boolean().optional(),
  includeThisMonth: z.boolean().optional(),
})
export type FixedExpenseInput = z.input<typeof fixedExpenseSchema>

export const budgetsSchema = z.array(z.object({ categoryId: z.string().min(1).max(64), amount: money })).max(200)
export type BudgetsInput = z.input<typeof budgetsSchema>

// ─── Productos ──────────────────────────────────────────────────────────────

/** Texto opcional para la tienda online (hasta 500 caracteres). Vacío lo borra; si no viene, no se toca. */
const storeText = z
  .string()
  .trim()
  .max(500, "Máximo 500 caracteres")
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null))

export const productSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(100),
  sku: optionalText(120),
  categoryName: optionalText(40),
  /** Descripción para la tienda online. Vacía la borra; si no viene, no se toca. */
  description: storeText,
  /** Usos y beneficios para la ficha de la tienda: un punto por línea. Opcionales. */
  uses: storeText,
  benefits: storeText,
  cost: money,
  price: positiveMoney,
  /** Precio por mayor y desde qué cantidad. Vacío (null o 0): no tiene. Si no viene, no se toca. */
  wholesalePrice: money.nullable().optional(),
  wholesaleMin: z.number().min(0).max(1_000_000).nullable().optional(),
  /** Por unidad, kilo, litro o metro. En kilos, litros y metros, el stock lleva decimales. */
  saleUnit: z.enum(SALE_UNITS).default("u"),
  stock: z.number().min(0).max(10_000_000),
  minStock: z.number().min(0).max(10_000_000),
  trackStock: z.boolean(),
  active: z.boolean(),
  /** Próximo vencimiento (AAAA-MM-DD) o vacío. */
  expiresAt: z.union([dateKey, z.literal("")]).optional(),
  /** Servicio (no lleva stock; se agenda y se reserva). */
  isService: z.boolean().optional(),
  /** Servicios: duración en minutos para la Agenda. */
  durationMin: z.number().int().min(5).max(720).nullable().optional(),
  /** Todos sus códigos de barras (el primero queda como principal). */
  codes: z.array(z.string().trim().min(1).max(120)).max(30, "Máximo 30 códigos por producto").optional(),
  /** Variantes a crear de una vez (talla, color, sabor…): cada una es un producto con su propio stock. */
  variants: z.array(z.object({ name: z.string().trim().min(1).max(40), stock: z.number().min(0).max(10_000_000) })).max(30, "Máximo 30 variantes a la vez").optional(),
  /** Combo: los productos que trae y cuántos de cada uno. Vacío: deja de ser combo. Si no viene, no se toca. */
  combo: z.array(z.object({ productId: z.string().min(1).max(64), quantity: z.number().positive().max(100_000) })).max(20, "Máximo 20 productos por combo").optional(),
  /** Al editar una variante: pasar el mismo costo y precio a las demás. */
  applyToVariants: z.boolean().optional(),
  /** Agregados que el cliente elige al pedir. Vacío: no tiene. Si no viene, no se toca. */
  addons: addonGroupsSchema.optional(),
})
/** Varios productos a la vez: solo viene lo que cambia, y lo que la pantalla mostraba (`was`). */
export const bulkProductsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      was: z.object({ cost: money, price: money }),
      cost: money.optional(),
      price: positiveMoney.optional(),
      minStock: z.number().min(0).max(10_000_000).optional(),
      /** Vacía: sin categoría. */
      categoryName: z.string().trim().max(40).optional(),
      active: z.boolean().optional(),
    }),
  )
  .min(1)
  .max(2000, "Guarda hasta 2.000 productos a la vez")
export type BulkProductsInput = z.input<typeof bulkProductsSchema>

export type ProductInput = z.input<typeof productSchema>

// ─── Herramientas ───────────────────────────────────────────────────────────

export const goalSchema = z.object({
  targetProfit: positiveMoney,
  marginPct: z.number().min(1).max(100),
  fixedCosts: money,
})
export type GoalInput = z.input<typeof goalSchema>

export const idSchema = z.string().min(1).max(64)

// ─── Inventario ─────────────────────────────────────────────────────────────

const optionalDate = z.union([dateKey, z.literal("")]).optional()
const lotCode = optionalText(40)

export const inventoryMovementSchema = z.object({
  productId: z.string().min(1, "Elige un producto"),
  type: z.enum(["IN", "OUT", "ADJUSTMENT", "WASTE"]),
  /** Entrada/salida: unidades que entran o salen. Ajuste: unidades contadas en total. */
  quantity: z.number().min(0).max(10_000_000),
  reason: optionalText(120),
  /** Entrada: cuándo vence lo que llegó y su número de lote. */
  expiresAt: optionalDate,
  lotCode,
  /** Salida o merma: de qué lote sale. */
  lotId: z.string().max(64).optional(),
})
export const lotEditSchema = z.object({ expiresAt: dateKey, code: lotCode })
export type LotEditInput = z.input<typeof lotEditSchema>
export const lotSchema = lotEditSchema.extend({ quantity: z.number({ error: "Ingresa la cantidad" }).positive("Ingresa una cantidad mayor a 0").max(10_000_000) })
export type LotInput = z.input<typeof lotSchema>
export type InventoryMovementInput = z.input<typeof inventoryMovementSchema>

// ─── Pagos pendientes a proveedores ─────────────────────────────────────────

// ─── Retiros del dueño, préstamos y balance ────────────────────────────────

export const withdrawalSchema = z
  .object({
    kind: z.enum(["MONEY", "GOODS", "DEPOSIT"]),
    amount: money.optional(),
    date: dateKey,
    source: z.enum(["CASH", "BANK"]).default("CASH"),
    productId: z.string().max(60).optional(),
    quantity: z.number().int().min(1, "Al menos 1 unidad").max(100_000).optional(),
    note: optionalText(200),
  })
  .refine((v) => (v.kind === "GOODS" ? Boolean(v.productId && v.quantity) : (v.amount ?? 0) > 0), {
    message: "Completa el monto o el producto y la cantidad",
    path: ["amount"],
  })
export type WithdrawalInput = z.input<typeof withdrawalSchema>

export const loanSchema = z.object({
  lender: z.string().trim().min(2, "¿A quién le debes?").max(80),
  /** Al anotar un préstamo nuevo: si la plata entró recién, a la caja o al banco. */
  receivedTo: z.enum(["CASH", "BANK"]).optional(),
  balance: money,
  installment: money.optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  note: optionalText(200),
})
export type LoanInput = z.input<typeof loanSchema>
/** Pago de una cuota: de dónde salió la plata, o NONE si ese pago ya está anotado de otra forma. */
export const loanPaymentSchema = z.object({ amount: positiveMoney, source: z.enum(["CASH", "BANK", "NONE"]) })
export type LoanPaymentInput = z.input<typeof loanPaymentSchema>

export const balanceSettingsSchema = z.object({
  ownerSalary: money.nullable().optional(),
  openingCash: money.nullable().optional(),
})
export type BalanceSettingsInput = z.input<typeof balanceSettingsSchema>

export const payableSchema = z.object({
  description: z.string().trim().min(2, "Escribe qué tienes que pagar").max(120),
  supplierName: optionalText(80),
  amount: positiveMoney,
  dueDate: dateKey,
  /** Es una factura a nombre del negocio (su IVA se descuenta en el mes de la factura). */
  hasInvoice: z.boolean().optional(),
  /** Fecha de la factura (si no viene, hoy). */
  invoiceDate: dateKey.optional(),
})
export type PayableInput = z.input<typeof payableSchema>

/** Un pago a proveedor: completo (sin monto) o un abono, con la fecha en que salió el dinero (sin fecha: ahora). */
export const payablePaymentSchema = z.object({ amount: positiveMoney.optional(), date: dateKey.optional() })

// ─── Pedidos a proveedores ──────────────────────────────────────────────────

const stockQuantity = z.number({ error: "Ingresa la cantidad" }).min(0).max(1_000_000)
const neededQuantity = z.number({ error: "Ingresa la cantidad" }).positive("Ingresa la cantidad").max(1_000_000)

export const purchaseOrderSchema = z.object({
  supplierName: z.string().trim().min(2, "Escribe a quién le pides").max(80),
  expectedAt: z.union([dateKey, z.literal("")]).optional(),
  note: optionalText(300),
  items: z
    .array(z.object({ productId: z.string().max(64).optional(), description: z.string().trim().min(2, "Escribe el producto").max(100), quantity: neededQuantity, unitCost: money }))
    .min(1, "Agrega al menos un producto")
    .max(100, "Máximo 100 productos por pedido"),
})
export type PurchaseOrderInput = z.input<typeof purchaseOrderSchema>

export const receiveOrderSchema = z.object({
  /** Lo que llegó en esta entrega (no la suma de las anteriores). */
  items: z.array(z.object({ id: z.string().min(1).max(64), received: stockQuantity, unitCost: money, expiresAt: optionalDate, lotCode })).min(1).max(100),
  /** Lo que falta no va a llegar: el pedido queda terminado. */
  close: z.boolean().default(false),
  updateCosts: z.boolean(),
  /** Pagado ahora (gasto), por pagar (pago pendiente) o ya anotado aparte. */
  payment: z.enum(["PAID", "PENDING", "NONE"]),
  dueDate: dateKey.optional(),
  hasInvoice: z.boolean().default(false),
  invoiceDate: dateKey.optional(),
})
export type ReceiveOrderInput = z.input<typeof receiveOrderSchema>

// ─── Transformar productos ──────────────────────────────────────────────────

export const transformationSchema = z.object({
  sourceId: z.string().min(1, "Elige el producto que usaste").max(64),
  quantity: neededQuantity,
  /** Lo que se perdió, si no se puede calcular restando (cuando se obtiene algo en otra medida). */
  waste: stockQuantity.default(0),
  outputs: z.array(z.object({ productId: z.string().min(1, "Elige qué obtuviste").max(64), quantity: neededQuantity })).min(1, "Agrega al menos un producto obtenido").max(30),
  updateCosts: z.boolean().default(true),
  note: optionalText(200),
})
export type TransformationInput = z.input<typeof transformationSchema>

// ─── Conciliación de cobros ─────────────────────────────────────────────────

export const depositSchema = z.object({ channel: z.enum(["CARD", "TRANSFER", "OTHER"]), amount: positiveMoney, date: dateKey, note: optionalText(120) })
export type DepositInput = z.input<typeof depositSchema>

// ─── Clientes y proveedores ─────────────────────────────────────────────────

const phone = optionalText(30)
const email = z
  .string()
  .trim()
  .max(120)
  .optional()
  .transform((v) => (v ? v.toLowerCase() : undefined))
  .refine((v) => !v || z.email().safeParse(v).success, "Correo inválido")

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(80),
  phone,
  email,
  notes: optionalText(300),
  /** Cliente mayorista: siempre paga el precio por mayor. */
  wholesale: z.boolean().optional(),
})
export type CustomerInput = z.input<typeof customerSchema>

/** RUT con su dígito verificador revisado; se guarda como "76123456-7". */
export const rutField = z
  .string()
  .trim()
  .max(20)
  .refine((v) => !v || parseRut(v) !== null, "Ese RUT no es válido")
  .transform((v) => parseRut(v) ?? undefined)

export const supplierSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(80),
  taxId: rutField.optional(),
  phone,
  email,
  products: optionalText(200),
  deliveryCost: money.optional(),
  notes: optionalText(300),
})
export type SupplierInput = z.input<typeof supplierSchema>

// ─── Fiado y caja ───────────────────────────────────────────────────────────

export const customerPaymentSchema = z.object({
  customerId: z.string().min(1),
  amount: positiveMoney,
  date: dateKey,
  paymentMethod: cashPaymentMethod,
  note: optionalText(200),
})
export type CustomerPaymentInput = z.input<typeof customerPaymentSchema>

export const cashClosingSchema = z.object({
  day: dateKey,
  opening: money,
  counted: money,
  /** Si los gastos del día se pagaron con el efectivo de la caja. */
  expensesFromCash: z.boolean(),
  note: optionalText(300),
})
export type CashClosingInput = z.input<typeof cashClosingSchema>

export const openShiftSchema = z.object({ opening: money })
export const closeShiftSchema = z.object({
  shiftId: z.string().min(1).max(40),
  counted: money,
  expensesFromCash: z.boolean(),
  note: optionalText(300),
})
export type CloseShiftInput = z.input<typeof closeShiftSchema>

// ─── Comandas ───────────────────────────────────────────────────────────────

/** El id lo pone el celular: así cada plato conserva lo que la cocina ya marcó como listo. */
export const comandaItemSchema = saleItemSchema.extend({
  id: z.string().regex(/^[\w-]{8,40}$/),
  note: optionalText(80),
  /** De quién es (Persona 1, 2, 3…) para separar la cuenta. */
  person: z.number().int().min(1).max(30).nullable().optional(),
})

export const comandaSchema = z.object({
  label: z.string().trim().min(1, "Ponle un nombre: mesa, cliente o pedido").max(40, "Máximo 40 caracteres"),
  items: z.array(comandaItemSchema).max(50, "Máximo 50 productos por comanda"),
})
export type ComandaInput = z.input<typeof comandaSchema>

export const comandaChargeSchema = z
  .object({
    paymentMethod,
    customerName: optionalText(80),
    ...discountFields,
    /** Propina: va aparte del total de la venta. */
    tip: money.optional(),
    /** Cuando cada uno paga lo suyo: qué platos (y cuántos) se cobran ahora. Sin esto se cobra todo lo que falta. */
    parts: z
      .array(z.object({ id: z.string().regex(/^[\w-]{8,40}$/), quantity: z.number().int().min(1).max(10_000) }))
      .min(1)
      .max(50)
      .refine((p) => new Set(p.map((x) => x.id)).size === p.length, "Hay productos repetidos")
      .optional(),
  })
  .refine((d) => d.paymentMethod !== "FIADO" || Boolean(d.customerName), FIADO_NEEDS_CUSTOMER)
  .refine((d) => d.paymentMethod !== "FIADO" || !d.tip, { message: "La propina no se puede dejar al fiado.", path: ["tip"] })
export type ComandaChargeInput = z.input<typeof comandaChargeSchema>

// ─── Agenda ─────────────────────────────────────────────────────────────────

export const appointmentSchema = z.object({
  customerName: z.string().trim().min(2, "Escribe el nombre del cliente").max(80),
  customerPhone: optionalText(20),
  /** Servicio guardado; si no, se escribe a mano (serviceName + price). */
  productId: z.string().min(1).max(40).optional(),
  serviceName: z.string().trim().min(2, "Escribe el servicio").max(100),
  price: money,
  staffId: z.string().min(1).max(40).optional(),
  /** Fecha AAAA-MM-DD y hora HH:MM en la zona del negocio. */
  date: dateKey,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida"),
  durationMin: z.number().int().min(5, "Mínimo 5 minutos").max(720, "Máximo 12 horas"),
  note: optionalText(300),
})
export type AppointmentInput = z.input<typeof appointmentSchema>

// ─── Promociones y cupones ──────────────────────────────────────────────────

const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const promotionSchema = z
  .object({
    name: z.string().trim().min(2, "Ponle un nombre (ej.: 2×1 en bebidas)").max(60, "Máximo 60 caracteres"),
    kind: z.enum(["PERCENT", "BUY_X_PAY_Y"]),
    percent: z.number().int().min(1, "Mínimo 1 %").max(90, "Máximo 90 %").nullable(),
    buyQty: z.number().int().min(2).max(20).nullable(),
    payQty: z.number().int().min(1).max(19).nullable(),
    scope: z.enum(["ALL", "PRODUCTS", "CATEGORY"]),
    productIds: z.array(z.string().min(1).max(40)).max(200),
    categoryId: z.string().min(1).max(40).nullable(),
    startsAt: dayKey.nullable(),
    endsAt: dayKey.nullable(),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7),
    fromTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
    toTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
    inStore: z.boolean(),
    online: z.boolean(),
    active: z.boolean(),
  })
  .refine((d) => d.kind !== "PERCENT" || d.percent !== null, { message: "Escribe el porcentaje de descuento", path: ["percent"] })
  .refine((d) => d.kind !== "BUY_X_PAY_Y" || (d.buyQty !== null && d.payQty !== null && d.payQty < d.buyQty), {
    message: "En “lleva X, paga Y”, Y tiene que ser menor que X (ej.: lleva 2, paga 1)",
    path: ["payQty"],
  })
  .refine((d) => d.scope !== "PRODUCTS" || d.productIds.length > 0, { message: "Elige al menos un producto", path: ["productIds"] })
  .refine((d) => d.scope !== "CATEGORY" || Boolean(d.categoryId), { message: "Elige la categoría", path: ["categoryId"] })
  .refine((d) => d.inStore || d.online, { message: "Elige dónde se aplica: en el local, en la tienda online o en los dos", path: ["inStore"] })
  .refine((d) => !d.startsAt || !d.endsAt || d.startsAt <= d.endsAt, { message: "La fecha de término es antes que la de inicio", path: ["endsAt"] })
  .refine((d) => (d.fromTime === null) === (d.toTime === null), { message: "Pon la hora de inicio y la de término", path: ["toTime"] })
export type PromotionInput = z.input<typeof promotionSchema>

export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Usa de 3 a 20 letras o números, sin espacios (ej.: BIENVENIDO10)"),
    percent: z.number().int().min(1).max(90).nullable(),
    amount: z.number().int().min(1).max(100_000_000_000).nullable(),
    minTotal: z.number().int().min(0).max(100_000_000_000),
    maxUses: z.number().int().min(1).max(1_000_000).nullable(),
    endsAt: dayKey.nullable(),
    active: z.boolean(),
  })
  .refine((d) => (d.percent === null) !== (d.amount === null), { message: "Elige un porcentaje o un monto de descuento", path: ["percent"] })
export type CouponInput = z.input<typeof couponSchema>

// ─── Tienda online ──────────────────────────────────────────────────────────

export const storeSettingsSchema = z.object({
  enabled: z.boolean(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Usa de 3 a 40 letras sin tilde, números o guiones (ej.: almacen-don-pedro)"),
  whatsapp: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^\d+]/g, ""))
    .refine((v) => v.replace(/\D/g, "").length >= 8 && v.replace(/\D/g, "").length <= 15, "Escribe un número de WhatsApp válido"),
  title: optionalText(60),
  message: optionalText(200),
  config: storeConfigSchema.optional(),
})
export type StoreSettingsInput = z.input<typeof storeSettingsSchema>

export const webOrderSchema = z.object({
  slug: z.string().trim().toLowerCase().max(40),
  customerName: z.string().trim().min(2, "Escribe tu nombre").max(60, "Máximo 60 caracteres"),
  customerPhone: optionalText(20),
  /** Para enviarle la confirmación con el enlace de seguimiento (opcional). */
  customerEmail: email,
  delivery: z.boolean(),
  note: optionalText(300),
  /** Dirección y zona del despacho. */
  address: optionalText(160),
  zoneId: optionalText(16),
  items: z
    // Con decimales en lo que se vende por kilo, litro o metro (el servidor revisa que la medida lo permita).
    .array(
      z.object({
        productId: z.string().min(1).max(40),
        quantity: z.number().positive().max(999),
        /** Agregados elegidos (el servidor revisa que sean del producto y calcula su precio). */
        addons: z.array(z.string().max(12)).max(40).optional(),
      }),
    )
    .min(1, "Agrega al menos un producto")
    .max(30, "Máximo 30 productos por pedido"),
  /** Cupón de descuento del negocio (opcional). */
  couponCode: optionalText(30),
  /** Mesa desde la que se pide con la carta QR (se revisa que sea una mesa del local). */
  table: optionalText(40),
  /** El total que veía el cliente: si las promociones cambiaron, se le avisa antes de crear el pedido. */
  expectedTotal: z.number().int().min(0).max(100_000_000_000).optional(),
  /** Campo trampa para robots: las personas no lo ven ni lo llenan. */
  website: z.string().max(200).optional(),
})
export type WebOrderInput = z.input<typeof webOrderSchema>

// ─── Cotizaciones ───────────────────────────────────────────────────────────

export const quoteSchema = z
  .object({
    /** Cliente guardado (opcional): si viene, se toman su nombre y contacto. */
    customerId: z.string().min(1).max(64).optional(),
    customerName: z.string().trim().min(2, "Escribe el nombre del cliente").max(80, "Máximo 80 caracteres"),
    customerPhone: phone,
    customerEmail: email,
    items: z.array(saleItemSchema).min(1, "Agrega al menos un producto o servicio").max(60, "Máximo 60 líneas"),
    discount: money.optional(),
    note: optionalText(600),
    validDays: z.number().int().min(1, "Mínimo 1 día").max(365, "Máximo 365 días"),
  })
  .refine((d) => !d.discount || d.discount < d.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0), {
    message: "El descuento no puede ser igual o mayor que el total.",
    path: ["discount"],
  })
export type QuoteInput = z.input<typeof quoteSchema>

/** Datos del negocio que salen en las cotizaciones. */
export const quoteInfoSchema = z.object({
  taxId: optionalText(20),
  address: optionalText(160),
  contactPhone: phone,
  contactEmail: email,
  quoteTerms: optionalText(600),
  quoteValidDays: z.number().int().min(1, "Mínimo 1 día").max(365, "Máximo 365 días"),
})
export type QuoteInfoInput = z.input<typeof quoteInfoSchema>

// ─── Descuentos ─────────────────────────────────────────────────────────────

export const discountRequestSchema = z.object({
  amount: positiveMoney,
  subtotal: positiveMoney,
  reason: z.string().trim().min(2, "Escribe el motivo del descuento").max(80, "Máximo 80 caracteres"),
  context: z.string().trim().min(1).max(40),
})
export type DiscountRequestInput = z.input<typeof discountRequestSchema>

// ─── Devoluciones ───────────────────────────────────────────────────────────

export const returnRequestSchema = z.object({
  saleId: z.string().min(1).max(64),
  items: z
    .array(z.object({ saleItemId: z.string().min(1).max(64), quantity: amountQuantity }))
    .min(1, "Elige qué productos se devuelven")
    .max(50)
    // Cada producto una sola vez (si se repitiera, podría devolverse más de lo vendido).
    .refine((items) => new Set(items.map((i) => i.saleItemId)).size === items.length, "Hay productos repetidos en la devolución"),
  reason: z.string().trim().min(2, "Escribe el motivo de la devolución").max(80, "Máximo 80 caracteres"),
  refundMethod: paymentMethod,
  restock: z.boolean(),
})
export type ReturnRequestInput = z.input<typeof returnRequestSchema>

/** Cambio: lo que se devuelve y lo que se lleva. `difference` es lo que se le mostró a quien atiende. */
export const exchangeSchema = returnRequestSchema.extend({
  newItems: z
    .array(z.object({ productId: z.string().min(1).max(64), quantity: amountQuantity }))
    .min(1, "Elige qué se lleva el cliente")
    .max(20)
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, "Hay productos repetidos en lo que se lleva"),
  difference: z.number().int(),
})
export type ExchangeInput = z.input<typeof exchangeSchema>

// ─── Recetas ────────────────────────────────────────────────────────────────

const recipeUnit = z.enum(RECIPE_UNITS, { error: "Elige la medida" })
const quantity = z.number({ error: "Ingresa la cantidad" }).positive("Ingresa una cantidad mayor a 0").max(10_000_000, "Cantidad demasiado alta")

export const recipeMaterialSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(60, "Máximo 60 caracteres"),
  unit: recipeUnit,
  packQty: quantity,
  packPrice: positiveMoney,
  /** Cuánto tienes ahora (en la misma medida). Vacío: no se lleva la cuenta. */
  stock: z.number().min(0, "No puede ser negativo").max(100_000_000).nullable().optional(),
  /** Fecha de vencimiento ("AAAA-MM-DD"); vacío si no vence o no se anota. */
  expiresAt: z.union([dateKey, z.literal("")]).optional(),
})
export type RecipeMaterialInput = z.input<typeof recipeMaterialSchema>

export const recipeSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(80, "Máximo 80 caracteres"),
  yieldUnits: z.number().int("Debe ser un número entero").min(1, "Rinde al menos 1 unidad").max(100_000),
  /** Cuánto pesa o mide todo lo que sale (opcional), para usar una parte dentro de otra receta. */
  batchQty: quantity.nullable().optional(),
  batchUnit: recipeUnit.nullable().optional(),
  overheadPct: z.number().min(0, "No puede ser negativo").max(1000),
  profitPct: z.number().min(0, "No puede ser negativo").max(10_000),
  items: z
    .array(
      z
        .object({ materialId: z.string().min(1).max(40).optional(), subRecipeId: z.string().min(1).max(40).optional(), quantity, unit: recipeUnit })
        .refine((i) => Boolean(i.materialId) !== Boolean(i.subRecipeId), "Elige el ingrediente"),
    )
    .min(1, "Agrega al menos un ingrediente")
    .max(40, "Máximo 40 ingredientes"),
})
export type RecipeInput = z.input<typeof recipeSchema>

export const materialPurchaseSchema = z.object({
  /** Cuánto se compró, en `unit` (compatible con la medida del material). */
  quantity: z.number({ error: "Ingresa la cantidad" }).positive("Ingresa una cantidad mayor a 0").max(10_000_000),
  unit: z.enum(RECIPE_UNITS),
  /** Lo que se pagó en total. */
  total: positiveMoney,
  /** Recalcular el precio del paquete con lo que se pagó. */
  updatePrice: z.boolean(),
  /** Anotar la compra como gasto. */
  addExpense: z.boolean(),
  hasInvoice: z.boolean().optional(),
  date: dateKey,
})
export type MaterialPurchaseInput = z.input<typeof materialPurchaseSchema>
