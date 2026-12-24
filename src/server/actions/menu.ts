"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { cleanMenuPrefs, type MenuPrefs } from "@/lib/menu-prefs"
import { requireBusiness } from "@/server/session"
import { toActionError, type ActionResult } from "@/server/actions/result"

const list = z.array(z.string().max(60)).max(60)
const schema = z.object({ favorites: list, closedGroups: list })

/** Guarda el menú de quien usa la app: sus favoritas y los grupos que dejó cerrados (es solo suyo). */
export async function saveMenuPrefs(input: MenuPrefs): Promise<ActionResult> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "No pudimos guardar tu menú. Intenta de nuevo." }
  try {
    const ctx = await requireBusiness()
    await db.businessMember.update({ where: { id: ctx.member.id }, data: cleanMenuPrefs(parsed.data) })
  } catch (error) {
    return toActionError(error)
  }
  return { ok: true }
}
