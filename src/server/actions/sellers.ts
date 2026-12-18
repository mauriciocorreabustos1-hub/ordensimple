"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { idSchema } from "@/lib/validations"
import { normalizeSellerCode, SELLER_CODE_RE, sellerCodeFrom } from "@/lib/sellers"
import { requireAdmin } from "@/server/admin"
import { audited } from "@/server/audit"
import { allowAttempt } from "@/server/rate-limit"
import { assignSeller } from "@/server/sellers"
import { requireBusiness } from "@/server/session"
import { toActionError, type ActionResult } from "@/server/actions/result"

// ─── Cliente: "¿Te atendió un vendedor?" ────────────────────────────────────

export async function applySellerCode(code: string): Promise<ActionResult> {
  const ctx = await requireBusiness()
  try {
    if (ctx.role !== "OWNER") return { ok: false, message: "Solo el dueño del negocio puede ingresar el código del vendedor." }
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip"
    if (!(await allowAttempt(`vendedor-codigo:${ctx.businessId}:${ip}`, 10, 60 * 60_000))) return { ok: false, message: "Demasiados intentos. Espera un rato." }
    const r = await assignSeller(ctx.businessId, code)
    if (!r.ok) return { ok: false, message: r.reason }
    revalidatePath("/dashboard/plan")
    return { ok: true, message: `Listo: ${r.name} quedó como tu vendedor.` }
  } catch (error) {
    return toActionError(error)
  }
}

// ─── Administración ─────────────────────────────────────────────────────────

const programSchema = z.object({
  commissionPercent: z.coerce.number().int().min(1).max(100),
  commissionPayments: z.coerce.number().int().min(1).max(120),
  firstMonthDiscount: z.coerce.number().int().min(0).max(90),
  holdDays: z.coerce.number().int().min(0).max(120),
})

export async function saveSellerProgram(input: z.input<typeof programSchema>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = programSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Revisa los números: comisión de 1 a 100 %, de 1 a 120 pagos, descuento de 0 a 90 % y espera de 0 a 120 días." }
  try {
    await db.sellerProgram.upsert({ where: { id: "default" }, create: { id: "default", ...parsed.data }, update: parsed.data })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  return audited("Cambió el programa de vendedores", { ok: true, message: "Programa de vendedores guardado. Rige para los próximos pagos." })
}

const sellerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(80),
  email: z.email("Escribe un correo válido").trim().toLowerCase().max(200),
  phone: z.string().trim().max(30).optional(),
  code: z.string().trim().max(30).optional(),
  note: z.string().trim().max(300).optional(),
})

export async function createSeller(input: z.input<typeof sellerSchema>): Promise<ActionResult<{ code: string }>> {
  await requireAdmin()
  const parsed = sellerSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Revisa los datos." }
  const d = parsed.data
  try {
    let code = d.code ? normalizeSellerCode(d.code) : sellerCodeFrom(d.name)
    if (!SELLER_CODE_RE.test(code)) return { ok: false, message: "El código debe tener de 3 a 30 letras minúsculas, números o guiones." }
    if (await db.seller.findUnique({ where: { email: d.email }, select: { id: true } })) return { ok: false, message: "Ya hay un vendedor con ese correo." }
    // Si el código está tomado (o choca con un enlace de "Invita a un amigo"), se le agrega un número.
    const taken = async (c: string) =>
      Boolean(
        (await db.seller.findUnique({ where: { code: c }, select: { id: true } })) ||
          (await db.business.findFirst({ where: { referralCode: c }, select: { id: true } })) ||
          (await db.specialLink.findUnique({ where: { code: c }, select: { id: true } })),
      )
    if (await taken(code)) {
      if (d.code) return { ok: false, message: "Ese código ya está en uso. Elige otro." }
      let n = 2
      while (await taken(`${code}-${n}`)) n++
      code = `${code}-${n}`
    }
    await db.seller.create({ data: { name: d.name, email: d.email, phone: d.phone || null, note: d.note || null, code } })
    revalidatePath("/admin", "layout")
    return audited("Creó un vendedor", { ok: true, message: `Vendedor creado. Su enlace: ordensimple.cl/v/${code}`, data: { code } })
  } catch (error) {
    return toActionError(error)
  }
}

export async function setSellerActive(id: string, active: boolean): Promise<ActionResult> {
  await requireAdmin()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Vendedor no encontrado." }
  let name = ""
  try {
    name = (await db.seller.update({ where: { id }, data: { active }, select: { name: true } })).name
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  return audited("Cambió un vendedor", { ok: true, message: active ? "Vendedor activado" : "Vendedor desactivado: su enlace deja de funcionar, pero sus comisiones ganadas se mantienen." }, `${name}: ${active ? "activado" : "desactivado"}`)
}

/** Marca como pagadas todas las comisiones que ya se pueden pagar (pasó el tiempo de espera). */
export async function markSellerPaid(sellerId: string): Promise<ActionResult> {
  await requireAdmin()
  if (!idSchema.safeParse(sellerId).success) return { ok: false, message: "Vendedor no encontrado." }
  try {
    const r = await db.sellerCommission.updateMany({ where: { sellerId, status: "PENDING", availableAt: { lte: new Date() } }, data: { status: "PAID", paidAt: new Date() } })
    if (!r.count) return { ok: false, message: "No hay comisiones por pagar a este vendedor." }
    revalidatePath("/admin", "layout")
    return audited("Marcó comisiones pagadas", { ok: true, message: `${r.count} ${r.count === 1 ? "comisión marcada" : "comisiones marcadas"} como pagadas.` }, `${(await db.seller.findUnique({ where: { id: sellerId }, select: { name: true } }))?.name ?? "Vendedor"}: ${r.count}`)
  } catch (error) {
    return toActionError(error)
  }
}

/** Anula una comisión (por ejemplo, si el pago se reembolsó). */
export async function voidCommission(id: string, note: string): Promise<ActionResult> {
  await requireAdmin()
  if (!idSchema.safeParse(id).success) return { ok: false, message: "Comisión no encontrada." }
  try {
    const r = await db.sellerCommission.updateMany({ where: { id, status: "PENDING" }, data: { status: "VOID", note: note.trim().slice(0, 200) || "Anulada" } })
    if (!r.count) return { ok: false, message: "Solo se pueden anular comisiones que todavía no se han pagado." }
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/admin", "layout")
  return audited("Anuló una comisión", { ok: true, message: "Comisión anulada" }, note.trim() || null)
}
