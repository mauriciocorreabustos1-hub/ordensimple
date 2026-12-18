import "server-only"
import { db } from "@/lib/db"
import { getSession } from "@/server/session"
import type { ActionResult } from "@/server/actions/result"

/**
 * Deja registro de lo que hizo un administrador y devuelve el mismo resultado. Solo anota lo que sí se hizo.
 * El detalle es el mensaje que vio la persona, o el que se indique si ese no dice sobre qué o quién fue.
 */
export async function audited<T = undefined>(action: string, result: ActionResult<T>, detail?: string | null): Promise<ActionResult<T>> {
  if (!result.ok) return result
  try {
    const session = await getSession()
    await db.adminAudit.create({ data: { actor: session?.user.email ?? "desconocido", action, detail: (detail ?? result.message ?? null)?.slice(0, 500) } })
  } catch (error) {
    // Lo que se pidió ya está hecho: no se le dice a la persona que falló.
    console.error("[auditoria] no se pudo registrar", action, error)
  }
  return result
}
