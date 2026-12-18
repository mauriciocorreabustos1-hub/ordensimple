import "server-only"
import { db } from "@/lib/db"

/**
 * Cuántas personas tienen cuenta en OrdenSimple (total) y cuántas la usaron en los últimos 30 días (active:
 * entraron a la app, según lastActiveAt o su sesión). Sin las cuentas de prueba. La portada se regenera cada
 * 10 minutos, así que los números se mantienen al día. Si la base de datos no responde, devuelve null y no se muestran.
 */
export async function getUserCount() {
  const real = { NOT: { email: { endsWith: ".test" } } }
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  try {
    const [total, active] = await Promise.all([
      db.user.count({ where: real }),
      db.user.count({ where: { ...real, OR: [{ lastActiveAt: { gte: since } }, { sessions: { some: { updatedAt: { gte: since } } } }] } }),
    ])
    return { total, active }
  } catch {
    return null
  }
}
