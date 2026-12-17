import Link from "next/link"
import { MadeBy } from "@/components/landing/made-by"
import { SocialButtons, WhatsAppButton } from "@/components/landing/social-links"
import { WhatsAppFloat } from "@/components/landing/whatsapp-float"
import { Logo } from "@/components/app/logo"
import { SmoothScroll } from "@/components/landing/smooth-scroll"
import { SiteHeader } from "@/components/landing/site-header"
import { CookieNotice } from "@/components/landing/cookie-notice"
import { EcosystemStrip } from "@/components/landing/ecosystem-strip"
import { MotionDirector } from "@/components/landing/motion-director"
import { SeasonStrip } from "@/components/landing/season-strip"

const FOOTER = [
  {
    title: "Producto",
    links: [
      { href: "/funciones", label: "Funciones" },
      { href: "/como-funciona", label: "Cómo funciona" },
      { href: "/precios", label: "Precios" },
      { href: "/calculadoras", label: "Calculadoras gratis" },
      { href: "/restaurantes", label: "Para restaurantes" },
      { href: "/rubros", label: "Para cada rubro" },
      { href: "/ordencrm", label: "Integración con OrdenCRM" },
      { href: "/ordensimple-vs-excel", label: "OrdenSimple vs. Excel" },
    ],
  },
  {
    title: "Recursos",
    links: [
      { href: "/guias", label: "Guías para tu negocio" },
      { href: "/preguntas-frecuentes", label: "Preguntas frecuentes" },
      { href: "/instalar", label: "Instalar en tu celular" },
      { href: "/desarrolladores", label: "API para desarrolladores" },
      { href: "/terminos", label: "Términos y condiciones" },
      { href: "/privacidad", label: "Política de privacidad" },
    ],
  },
  {
    title: "Cuenta",
    links: [
      { href: "/login", label: "Iniciar sesión" },
      { href: "/registro", label: "Crear cuenta" },
    ],
  },
]

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {/* Antes de pintar: marca si el equipo permite movimiento y, la primera vez en la portada, muestra la pantalla de entrada. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `if(!matchMedia("(prefers-reduced-motion: reduce)").matches){var d=document.documentElement;d.classList.add("motion");try{if(location.pathname==="/"&&!sessionStorage.getItem("ordensimple-intro")){sessionStorage.setItem("ordensimple-intro","1");d.classList.add("intro");setTimeout(function(){d.classList.remove("intro")},3000)}}catch(e){}}`,
        }}
      />
      <SmoothScroll />
      <MotionDirector />
      <div data-progress aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left scale-x-0 bg-primary motion-reduce:hidden" />
      <SeasonStrip />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <footer className="bg-deep text-deep-foreground">
        <EcosystemStrip />
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 border-t border-deep-foreground/15 px-4 py-10 sm:px-6 sm:py-12 md:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-2 flex flex-col items-start space-y-3 md:col-span-1">
            <Logo onDark />
            <p className="max-w-xs text-sm text-deep-foreground/75">
              Administra tu negocio sin complicarte. Hecho en Chile para emprendedores y pymes.
            </p>
            <div className="w-full space-y-2 pt-1 text-left text-foreground md:max-w-xs">
              <p className="text-sm font-medium text-deep-foreground">Síguenos</p>
              <SocialButtons className="max-md:grid-cols-2 max-md:[&_span:last-child:not(:has(*))]:hidden" />
              <p className="pt-2 text-sm font-medium text-deep-foreground">¿Dudas? Escríbenos</p>
              <WhatsAppButton />
            </div>
          </div>
          {FOOTER.map((col) => (
            <div key={col.title} className="space-y-2 text-sm max-md:nth-2:row-span-2">
              <p className="font-medium">{col.title}</p>
              <ul className="space-y-1 text-deep-foreground/75 md:space-y-1.5">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="hover:text-deep-foreground hover:underline max-md:inline-flex max-md:min-h-8 max-md:items-center">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {/* La palabra grande del pie: letra por letra al llegar; con el mouse, las letras se levantan. */}
        <div className="mx-auto max-w-6xl overflow-hidden px-4 sm:px-6" aria-hidden>
          <p data-footer-word className="flex justify-between pb-[0.12em] font-display text-[length:min(15vw,11.25rem)] leading-none font-semibold tracking-tight text-deep-foreground/90 select-none">
            {"OrdenSimple".split("").map((ch, i) => (
              <span key={i} className="inline-block">
                {ch}
              </span>
            ))}
          </p>
        </div>
        <div className="border-t border-deep-foreground/15">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-5 pb-20 sm:px-6 md:flex-row md:justify-between md:pr-48 md:pb-5">
            <p className="text-center text-xs text-deep-foreground/70 md:text-left">
              © {new Date().getFullYear()} OrdenSimple, un producto de Orfex Group. Todos los derechos reservados.
            </p>
            <MadeBy onDark />
          </div>
        </div>
      </footer>
      <WhatsAppFloat />
      <CookieNotice />
    </div>
  )
}
