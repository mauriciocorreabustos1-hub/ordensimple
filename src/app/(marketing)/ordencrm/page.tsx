import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRight, KeyRound, Link2, RefreshCw, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { LogoMark } from "@/components/app/logo"

export const metadata: Metadata = {
  title: "Integración con OrdenCRM: ventas y clientes",
  description: "Conecta OrdenSimple con OrdenCRM: tus clientes, ventas y cotizaciones pasan solos al CRM para hacer seguimiento comercial. Sin planillas ni copiar datos.",
  alternates: { canonical: "/ordencrm" },
}

const CRM_URL = "https://www.ordencrm.cl/?utm_source=ordensimple&utm_medium=referral&utm_campaign=integracion"
const SETTINGS = "/dashboard/configuracion?seccion=integraciones"

const SYNC = [
  { what: "Clientes", how: "Cada cliente de OrdenSimple aparece como contacto, con su nombre, correo y teléfono." },
  { what: "Ventas con cliente", how: "Quedan como negocios ganados, con sus productos y el total." },
  { what: "Cotizaciones", how: "Avanzan solas en el embudo según lo que responde tu cliente." },
  { what: "Productos", how: "Tu catálogo con precios, para tenerlo a mano en el CRM." },
]

const STAGES = [
  ["Cotización enviada", "Propuesta"],
  ["Cotización aceptada o pagada online", "Negociación"],
  ["Cotización vendida o venta con cliente", "Ganado"],
  ["Cotización rechazada", "Perdido"],
]

const STEPS = [
  { icon: KeyRound, title: "Crea una clave", text: "En OrdenSimple, en Configuración, sección Integraciones, crea una clave de API y cópiala." },
  { icon: Link2, title: "Pégala en OrdenCRM", text: "En OrdenCRM abre Integraciones, elige “Vincular OrdenSimple” y pega la dirección de la API y la clave." },
  { icon: RefreshCw, title: "Listo, queda sincronizado", text: "OrdenCRM importa tus datos y luego trae solo lo que cambia. Con los avisos, cada venta llega al instante." },
]

const FAQ = [
  {
    q: "¿OrdenCRM puede cambiar o borrar mis datos de OrdenSimple?",
    a: "No. La conexión es de lectura: OrdenCRM lee tus clientes, ventas, cotizaciones y productos, pero no puede modificar ni borrar nada en OrdenSimple.",
  },
  {
    q: "¿Se duplican los clientes si sincronizo varias veces?",
    a: "No. Cada registro se actualiza por su identificador. Y si ya tenías en el CRM un contacto cargado a mano con el mismo correo, se unen en uno solo.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "La conexión desde OrdenSimple está incluida en todos los planes. OrdenCRM tiene sus propios planes: revísalos en ordencrm.cl.",
  },
  {
    q: "¿Cómo desconecto OrdenCRM?",
    a: "Revoca la clave en Configuración, sección Integraciones. Desde ese momento OrdenCRM deja de recibir tus datos y los avisos que creó se eliminan.",
  },
  {
    q: "¿Puedo conectar otra app?",
    a: "Sí. La misma API sirve para cualquier app. Pásale a quien la desarrolla la documentación en ordensimple.cl/desarrolladores.",
  },
]

function CrmMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- SVG pequeño y fijo
  return <img src="/brand/ordencrm/ordencrm-isotipo.svg" alt="" width={56} height={56} className={className} />
}

export default function OrdenCrmPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Integración con OrdenCRM", path: "/ordencrm" }]} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />

      <section className="ruled-page">
        <Container className="grid items-center gap-12 pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="space-y-6 pl-5 sm:pl-8">
            <h1 className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[72px]">
              Conecta OrdenSimple con OrdenCRM
            </h1>
            <p className="max-w-xl text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">
              Tus clientes, ventas y cotizaciones pasan solos a OrdenCRM, el CRM de nuestro equipo, para hacer seguimiento comercial:
              a quién llamar, qué negocios están en curso y cuánto vas a cerrar.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-12 px-6 text-base" asChild>
                <SignupLink inApp={SETTINGS} loggedInLabel="Crear mi clave">
                  Crear mi cuenta gratis
                </SignupLink>
              </Button>
              <Button size="lg" variant="outline" className="h-12 bg-card px-6 text-base" asChild>
                <a href={CRM_URL} target="_blank" rel="noopener">
                  Conocer OrdenCRM
                  <ArrowUpRight aria-hidden />
                </a>
              </Button>
            </div>
          </div>
          {/* Una venta de OrdenSimple (boleta) que llega a OrdenCRM como negocio ganado. Datos de ejemplo. */}
          <div aria-hidden className="relative mx-auto min-h-64 w-full max-w-md pt-2 pb-16">
            <div className="receipt-edge w-72 -rotate-2 bg-[#fbfaf6] px-5 pt-4 pb-8 font-mono text-[12px] leading-6 text-[#13201c] drop-shadow-[0_16px_26px_rgb(0_40_30/0.14)]">
              <div className="flex items-center gap-2 border-b border-dashed border-[#13201c]/30 pb-2 font-sans text-sm font-semibold">
                <LogoMark className="size-5" />
                Venta en OrdenSimple
              </div>
              <p className="mt-2 flex justify-between"><span>Cliente</span><span>Carla Muñoz</span></p>
              <p className="flex justify-between"><span>2 × Cemento</span><span>$15.980</span></p>
              <p className="flex justify-between"><span>1 × Taladro</span><span>$29.920</span></p>
              <p className="mt-1 flex justify-between border-t border-dashed border-[#13201c]/30 pt-1 font-semibold"><span>Total</span><span>$45.900</span></p>
            </div>
            <div className="absolute right-0 bottom-0 z-10 w-56 rotate-1 rounded-xl border bg-card p-4 shadow-[0_20px_40px_-24px_rgb(0_0_0/0.35)]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CrmMark className="size-5" />
                En OrdenCRM
              </div>
              <p className="mt-3 font-semibold">Carla Muñoz</p>
              <p className="text-sm text-muted-foreground">Venta con cliente</p>
              <div className="mt-3 flex items-center justify-between">
                <span className="tabular font-display text-lg font-semibold">$45.900</span>
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">Ganado</span>
              </div>
            </div>
          </div>
        </Container>
      </section>

      <Section>
        <SectionTitle title="Qué pasa a OrdenCRM" />
        <ul className="mt-10 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
          {SYNC.map((s) => (
            <li key={s.what} className="space-y-1.5 border-t-2 border-foreground/80 py-4">
              <h3 className="font-display text-lg font-semibold">{s.what}</h3>
              <p className="text-[15px] text-pretty text-muted-foreground">{s.how}</p>
            </li>
          ))}
        </ul>
        <div className="mt-10 max-w-2xl overflow-hidden rounded-2xl border bg-card">
          <table className="w-full text-left text-sm">
            <caption className="border-b px-4 py-3 text-left font-semibold">Cómo avanza cada negocio en el embudo</caption>
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">En OrdenSimple</th>
                <th scope="col" className="px-4 py-2 font-medium">Etapa en OrdenCRM</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {STAGES.map(([from, to]) => (
                <tr key={from}>
                  <td className="px-4 py-2.5">{from}</td>
                  <td className="px-4 py-2.5 font-medium">{to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section muted>
        <SectionTitle title="Se conecta en tres pasos" />
        {/* Tres pasos en orden, unidos por una línea punteada. */}
        <ol className="relative mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          <span aria-hidden className="absolute top-5 right-[16%] left-5 hidden border-t-2 border-dashed border-foreground/25 md:block" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative space-y-3">
              <span className="relative flex size-10 items-center justify-center rounded-full border-2 border-primary bg-background font-display font-semibold text-primary">
                {i + 1}
              </span>
              <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
                <s.icon className="size-5 text-primary" aria-hidden />
                {s.title}
              </h3>
              <p className="max-w-xs text-pretty text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 flex max-w-2xl gap-2.5 text-sm text-pretty text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>
            La clave solo permite leer tus datos, se muestra una sola vez y la puedes revocar cuando quieras. ¿Quieres conectar otra app? Mira
            la{" "}
            <Link href="/desarrolladores" className="font-medium text-primary underline-offset-4 hover:underline">
              documentación de la API
            </Link>
            .
          </span>
        </p>
      </Section>

      <Section>
        <SectionTitle title="Preguntas sobre la integración" />
        <div className="mt-8 max-w-3xl">
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaSection title="Vende en OrdenSimple, haz seguimiento en OrdenCRM" text="Crea tu cuenta gratis, crea tu clave y conecta los dos en un par de minutos." />
    </>
  )
}
