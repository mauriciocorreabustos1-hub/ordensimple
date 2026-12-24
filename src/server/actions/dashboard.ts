"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { WIDGET_IDS } from "@/lib/dashboard-widgets"
import { requireBusiness } from "@/server/session"
import { toActionError, type ActionResult } from "@/server/actions/result"

const hiddenSchema = z.array(z.enum(WIDGET_IDS as [string, ...string[]])).max(WIDGET_IDS.length)

/** Guarda qué secciones del inicio esconde quien usa la app (es solo suyo: no cambia lo que ven los demás). */
export async function setHiddenWidgets(hidden: string[]): Promise<ActionResult> {
  const ctx = await requireBusiness()
  const parsed = hiddenSchema.safeParse(Array.isArray(hidden) ? [...new Set(hidden)] : hidden)
  if (!parsed.success) return { ok: false, message: "No pudimos guardar tu inicio. Intenta de nuevo." }
  try {
    await db.businessMember.update({ where: { id: ctx.member.id }, data: { hiddenWidgets: parsed.data } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard")
  return { ok: true, message: "Inicio guardado" }
}
