import type { MetadataRoute } from "next"
import { getAppUrl } from "@/lib/app-url"

const DISALLOW = ["/dashboard", "/onboarding", "/admin", "/api/", "/pedido/", "/cotizacion/", "/tarjeta/", "/cobro/", "/vendedor", "/v/", "/pagar/"]

/**
 * Buscadores con IA y los asistentes que abren una página cuando alguien pregunta. Entran a lo mismo que todos, pero se
 * nombran: así queda claro que las páginas públicas están abiertas para ellos.
 */
const AI_SEARCH = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User", "Bingbot", "Applebot"]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      { userAgent: AI_SEARCH, allow: "/", disallow: DISALLOW },
    ],
    sitemap: `${getAppUrl()}/sitemap.xml`,
  }
}
