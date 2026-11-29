import { NextResponse } from "next/server"
import { SELLER_COOKIE, SELLER_COOKIE_MAX_AGE } from "@/lib/sellers"
import { findActiveSeller } from "@/server/sellers"

// Enlace de un vendedor (ordensimple.cl/v/maria-soto): guarda quién lo atendió y lleva al registro. Al crear su negocio
// queda ligado a ese vendedor, que gana comisión cuando paga el plan.
export async function GET(request: Request, ctx: RouteContext<"/v/[code]">) {
  const { code } = await ctx.params
  const seller = await findActiveSeller(code)
  if (!seller) return NextResponse.redirect(new URL("/", request.url))
  const response = NextResponse.redirect(new URL(`/registro?utm_source=vendedor&utm_campaign=${seller.code}`, request.url))
  response.cookies.set(SELLER_COOKIE, seller.code, {
    maxAge: SELLER_COOKIE_MAX_AGE,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  })
  return response
}
