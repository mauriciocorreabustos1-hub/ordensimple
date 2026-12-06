import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Logo } from "@/components/app/logo"

// Página no encontrada: un comprobante "anulado", con la misma boleta de la marca, y adónde ir en vez.
const GO = [
  { href: "/funciones", label: "Qué hace OrdenSimple" },
  { href: "/precios", label: "Precios y planes" },
  { href: "/calculadoras", label: "Calculadoras gratis" },
  { href: "/preguntas-frecuentes", label: "Preguntas frecuentes" },
]

export default function NotFound() {
  return (
    <div className="ruled-page flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-12 px-4 pb-16 sm:px-6 md:grid-cols-2">
        <div className="space-y-5">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Esta página no está en el cuaderno</h1>
          <p className="max-w-md text-pretty text-muted-foreground">
            Puede que el enlace esté mal escrito o que la página se haya movido. Si llegaste desde una tienda o una página de un negocio, pídele el enlace nuevo.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button size="lg" className="h-12 px-6" asChild>
              <Link href="/">Volver al inicio</Link>
            </Button>
            <Button size="lg" variant="outline" className="h-12 bg-card px-6" asChild>
              <Link href="/login">Entrar a mi negocio</Link>
            </Button>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[19rem] drop-shadow-xl" aria-hidden>
          <div className="receipt-edge bg-[#fbfaf6] px-6 pt-6 pb-9 font-mono text-[13px] text-[#13201c]">
            <div className="text-center">
              <p className="text-sm font-semibold">Comprobante</p>
              <p className="text-[11px] text-[#5b6b66]">Página solicitada · N° 404</p>
            </div>
            <div className="my-4 space-y-2 border-y border-dashed border-[#13201c]/25 py-4">
              {GO.map((g) => (
                <p key={g.href} className="flex items-baseline">
                  <span>{g.label}</span>
                  <span className="mx-2 flex-1 -translate-y-[3px] border-b border-dotted border-[#13201c]/30" />
                  <span>disponible</span>
                </p>
              ))}
            </div>
            <p className="flex justify-between text-base font-semibold">
              <span>Esta página</span>
              <span>—</span>
            </p>
            <p className="mt-5 flex justify-center">
              <span className="-rotate-6 rounded border-2 border-[#c2410c] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[#c2410c]">NO ENCONTRADA</span>
            </p>
          </div>
        </div>
      </main>
      <nav aria-label="Páginas útiles" className="mx-auto w-full max-w-5xl px-4 pb-10 sm:px-6">
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {GO.map((g) => (
            <li key={g.href}>
              <Link href={g.href} className="text-primary underline-offset-4 hover:underline">
                {g.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
