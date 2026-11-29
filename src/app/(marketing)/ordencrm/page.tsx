import type { Metadata } from "next"
import Link from "next/link"
import { ArrowUpRight, KeyRound, Link2, RefreshCw, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { LogoMark } from "@/components/app/logo"

export const metadata: Metadata = {
  title: "Integración con OrdenCRM",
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
          {/* Los dos productos unidos: como dos hojas abrochadas. */}
          <div aria-hidden className="flex items-center justify-center gap-5 rounded-3xl border bg-card p-10 shadow-sm">
            <span className="flex size-20 items-center justify-center rounded-2xl bg-primary/10">
              <LogoMark className="size-12" />
            </span>
            <span className="h-px w-16 border-t-2 border-dashed border-foreground/30" />
            <span className="flex size-20 items-center justify-center rounded-2xl bg-[#FFC400]/15">
              <CrmMark className="size-12" />
            </span>
          </div>
        </Container>
      </section>

      <Section>
        <SectionTitle title="Qué pasa a OrdenCRM" />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SYNC.map((s) => (
            <li key={s.what} className="space-y-2 rounded-2xl border bg-card p-5">
              <h3 className="font-semibold">{s.what}</h3>
              <p className="text-sm text-pretty text-muted-foreground">{s.how}</p>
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
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="space-y-3 rounded-2xl border bg-card p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <s.icon className="size-5" />
                </span>
                <span className="tabular text-sm font-medium text-muted-foreground">Paso {i + 1}</span>
              </div>
              <h3 className="font-display text-xl font-semibold">{s.title}</h3>
              <p className="text-pretty text-muted-foreground">{s.text}</p>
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
