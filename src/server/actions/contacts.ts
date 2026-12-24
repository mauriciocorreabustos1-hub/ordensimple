"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/currency"
import { can } from "@/lib/roles"
import { getCustomerBalance } from "@/server/queries/fiado"
import { canUseFeature } from "@/lib/plans"
import { customerSchema, idSchema, supplierSchema, type CustomerInput, type SupplierInput } from "@/lib/validations"
import { logActivity } from "@/server/activity"
import { assertCan, requireBusiness } from "@/server/session"
import { toActionError, validationError, type ActionResult } from "@/server/actions/result"
import { notifyIntegrations } from "@/server/webhooks"
import { ID } from "@/lib/api-v1"

// ─── Clientes ───────────────────────────────────────────────────────────────

export async function saveCustomer(id: string | null, input: CustomerInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireBusiness()
  const parsed = customerSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const data = {
    name: parsed.data.name,
    phone: parsed.data.phone ?? null,
    email: parsed.data.email ?? null,
    notes: parsed.data.notes ?? null,
    wholesale: parsed.data.wholesale,
  }

  try {
    assertCan(ctx, "customers:manage")
    if (!canUseFeature(ctx.business.plan, "customers")) return { ok: false, message: "Clientes es parte del plan Pro." }

    let customerId: string
    if (id) {
      const parsedId = idSchema.safeParse(id)
      if (!parsedId.success) return { ok: false, message: "Cliente no encontrado." }
      const { count } = await db.customer.updateMany({ where: { id: parsedId.data, businessId: ctx.businessId }, data })
      if (count === 0) return { ok: false, message: "Cliente no encontrado." }
      customerId = parsedId.data
    } else {
      customerId = (await db.customer.create({ data: { ...data, businessId: ctx.businessId } })).id
    }
    revalidatePath("/dashboard", "layout")
    notifyIntegrations(ctx.businessId, id ? "cliente.actualizado" : "cliente.creado", ID.customer(customerId))
    return { ok: true, message: id ? "Cliente actualizado" : "Cliente creado", data: { id: customerId } }
  } catch (error) {
    return toActionError(error)
  }
}

export async function deleteCustomer(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Cliente no encontrado." }

  try {
    assertCan(ctx, "customers:manage")
    // Las ventas se conservan; solo pierden el vínculo con el cliente.
    const customer = await db.customer.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId }, select: { name: true, loyaltyCard: { select: { balance: true } } } })
    if (!customer) return { ok: false, message: "Cliente no encontrado." }
    // Con él se borran sus abonos (plata que entró), su cuenta de fiado y su tarjeta de fidelidad: aunque esté al día, solo quien puede borrar ventas.
    const [debt, payments] = await Promise.all([
      getCustomerBalance(ctx.businessId, parsedId.data),
      db.customerPayment.aggregate({ where: { businessId: ctx.businessId, customerId: parsedId.data }, _sum: { amount: true } }),
    ])
    const paid = payments._sum.amount ?? 0
    // La condición va en el mismo borrado, por si le anotan un fiado o un abono justo ahora.
    const noCredit = can(ctx.role, "sales:delete") ? {} : { payments: { none: {} }, sales: { none: { paymentMethod: "FIADO" as const } }, loyaltyCard: { is: null } }
    const { count } = await db.customer.deleteMany({ where: { id: parsedId.data, businessId: ctx.businessId, ...noCredit } })
    if (count === 0) return { ok: false, message: `${customer.name} tiene fiado, abonos o una tarjeta de fidelidad. Solo el dueño o un administrador puede eliminarlo.` }
    const card = customer.loyaltyCard
    const lost = [debt > 0 ? `debía ${formatMoney(debt, ctx.currency)}` : "", paid > 0 ? `tenía ${formatMoney(paid, ctx.currency)} en abonos` : "", card ? `tenía una tarjeta de fidelidad con saldo ${card.balance}` : ""].filter(Boolean).join(" y ")
    await logActivity(ctx, "contactos", `Eliminó al cliente ${customer.name}${lost ? `, que ${lost}` : ""}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Cliente eliminado" }
}

// ─── Proveedores ────────────────────────────────────────────────────────────

export async function saveSupplier(id: string | null, input: SupplierInput): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = supplierSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const data = {
    name: parsed.data.name,
    taxId: parsed.data.taxId ?? null,
    phone: parsed.data.phone ?? null,
    email: parsed.data.email ?? null,
    products: parsed.data.products ?? null,
    deliveryCost: parsed.data.deliveryCost ?? null,
    notes: parsed.data.notes ?? null,
  }

  try {
    assertCan(ctx, "suppliers:manage")
    if (!canUseFeature(ctx.business.plan, "suppliers")) return { ok: false, message: "Proveedores es parte del plan Pro." }

    if (id) {
      const parsedId = idSchema.safeParse(id)
      if (!parsedId.success) return { ok: false, message: "Proveedor no encontrado." }
      const { count } = await db.supplier.updateMany({ where: { id: parsedId.data, businessId: ctx.businessId }, data })
      if (count === 0) return { ok: false, message: "Proveedor no encontrado." }
    } else {
      await db.supplier.create({ data: { ...data, businessId: ctx.businessId } })
    }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: id ? "Proveedor actualizado" : "Proveedor creado" }
}

export async function deleteSupplier(id: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsedId = idSchema.safeParse(id)
  if (!parsedId.success) return { ok: false, message: "Proveedor no encontrado." }

  try {
    assertCan(ctx, "suppliers:manage")
    // Los gastos se conservan; solo pierden el vínculo con el proveedor.
    const supplier = await db.supplier.findFirst({ where: { id: parsedId.data, businessId: ctx.businessId }, select: { name: true } })
    const { count } = await db.supplier.deleteMany({ where: { id: parsedId.data, businessId: ctx.businessId } })
    if (!supplier || count === 0) return { ok: false, message: "Proveedor no encontrado." }
    await logActivity(ctx, "contactos", `Eliminó al proveedor ${supplier.name}`)
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard", "layout")
  return { ok: true, message: "Proveedor eliminado" }
}
