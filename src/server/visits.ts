import "server-only"
import { createHash } from "node:crypto"
import { getAppUrl } from "@/lib/app-url"
import { isBot } from "@/lib/links"
import { allowAttempt } from "@/server/rate-limit"

/**
 * Quién visita una página pública, para contar visitas: ignora robots y envíos desde otros sitios, no guarda la IP (solo
 * una huella anónima que cambia cada día) y frena a quien envíe demasiados. Null: no se cuenta.
 */
export async function readVisitor(request: Request, scope: string) {
  const ua = request.headers.get("user-agent") ?? ""
  if (isBot(ua)) return null
  const origin = request.headers.get("origin")
  if (origin) {
    try {
      const host = new URL(origin).host
      if (host !== new URL(getAppUrl()).host && host !== "localhost:3000" && host !== "ordensimple.cl" && !host.endsWith(".ordensimple.cl")) return null
    } catch {
      return null
    }
  }
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "same-site") return null
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "?"
  const day = new Date().toISOString().slice(0, 10)
  const print = (value: string) => createHash("sha256").update(`${scope}|${value}|${day}|${process.env.BETTER_AUTH_SECRET ?? scope}`).digest("base64url").slice(0, 22)
  const visitor = print(`${ip}|${ua}`)
  if (!(await allowAttempt(`${scope}-ip:${print(ip)}`, 300, 10 * 60_000)) || !(await allowAttempt(`${scope}:${visitor}`, 120, 10 * 60_000))) return null
  return { visitor, ua }
}
