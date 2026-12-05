import type { MetadataRoute } from "next"
import { getAppUrl } from "@/lib/app-url"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/onboarding", "/admin", "/api/", "/pedido/", "/cotizacion/", "/tarjeta/", "/cobro/", "/vendedor", "/v/", "/pagar/"] },
    sitemap: `${getAppUrl()}/sitemap.xml`,
  }
}
