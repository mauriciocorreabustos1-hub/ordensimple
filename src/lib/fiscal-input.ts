import { z } from "zod"
import { DOC_TYPES, NO_VAT } from "@/lib/fiscal"
import { dateKey, idSchema, optionalText, rutField } from "@/lib/validations"

const amount = z.number().int().min(0, "No puede ser negativo").max(2_000_000_000)

export const fiscalSettingsSchema = z.object({
  taxId: rutField.refine((v) => v !== undefined, "Escribe el RUT de tu negocio"),
  ai: z.boolean().optional(),
})

/** Corregir a mano lo que se leyó de una imagen. */
export const fiscalDocSchema = z.object({
  direction: z.enum(["PURCHASE", "SALE"]),
  type: z.number().int().refine((t) => Object.hasOwn(DOC_TYPES, t), "Elige el tipo"),
  folio: z.string().trim().regex(/^\d{1,10}$/, "Solo números"),
  partyRut: rutField.optional(),
  partyName: optionalText(100),
  date: dateKey,
  dueDate: z.union([dateKey, z.literal("")]).optional(),
  net: amount,
  exempt: amount,
  vat: amount,
  otherTax: z.number().int().min(-2_000_000_000).max(2_000_000_000),
  total: amount.min(1, "Escribe el total"),
})
export type FiscalDocInput = z.input<typeof fiscalDocSchema>

export const approveSchema = z.object({
  /** PAID: gasto pagado. PENDING: por pagar. LINK: ya estaba anotado. DISCOUNT: se resta de lo que se debe. NONE: solo archivar. */
  mode: z.enum(["PAID", "PENDING", "LINK", "DISCOUNT", "NONE"]),
  linkId: idSchema.optional(),
  linkKind: z.enum(["expense", "payable", "sale"]).optional(),
  /** Un proveedor que ya existe; sin elegir, se busca por RUT o se crea. */
  supplierId: idSchema.optional(),
  categoryId: idSchema.optional(),
  paidOn: dateKey.optional(),
  dueDate: dateKey.optional(),
  /** La persona confirmó que es otra compra, aunque ya haya algo anotado por el mismo monto y fecha. */
  isNew: z.boolean().optional(),
  items: z
    .array(
      z.object({
        id: idSchema,
        productId: idSchema.nullable(),
        factor: z.number().min(0.001).max(100_000),
        stock: z.boolean(),
        cost: z.boolean(),
      }),
    )
    .max(300),
})
export type ApproveInput = z.input<typeof approveSchema>

/** Los productos de una factura que llegó sin detalle. */
export const fiscalItemsSchema = z
  .array(
    z.object({
      description: z.string().trim().min(1, "Falta el nombre").max(200),
      quantity: z.number().min(0.001, "Falta la cantidad").max(1_000_000),
      amount: amount.min(1, "Falta el monto"),
      exempt: z.boolean(),
    }),
  )
  .max(100)
export type FiscalItemInput = z.input<typeof fiscalItemsSchema>[number]

export const monthKey = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Mes inválido")
export const fiscalVatSchema = z.object({ period: monthKey, noVat: z.string().refine((v) => Object.hasOwn(NO_VAT, v), "Elige el motivo").nullable() })
export const receiptsSchema = z.object({ month: monthKey, receipts: amount, receiptsExempt: amount })
