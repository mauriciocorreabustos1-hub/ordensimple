"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { requireBusiness } from "@/server/session"
import { toActionError, type ActionResult } from "@/server/actions/result"

const schema = z.object({ ids: z.array(z.string().min(1).max(60)).min(1).max(50), done: z.boolean() })

/** Marca avisos como listos (salen de la lista) o los devuelve. Cada persona solo toca los suyos de este negocio. */
export async function setAlertsDone(ids: string[], done: boolean): Promise<ActionResult> {
  const parsed = schema.safeParse({ ids, done })
  if (!parsed.success) return { ok: false, message: "No pudimos guardar el cambio. Recarga la página." }
  try {
    const ctx = await requireBusiness()
    await db.notification.updateMany({ where: { id: { in: parsed.data.ids }, userId: ctx.user.id, businessId: ctx.businessId, type: "ALERT" }, data: { doneAt: done ? new Date() : null } })
  } catch (error) {
    return toActionError(error)
  }
  revalidatePath("/dashboard/avisos")
  return { ok: true }
}
