import type { Metadata } from "next"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { Testimonials } from "@/components/landing/testimonials"
import { BILLING_ENABLED, PLANS } from "@/lib/plans"

const PATH = "/software-de-gestion-para-pymes"

export const metadata: Metadata = {
  title: "Software de gestión para pymes en Chile, gratis",
  description:
    "Programa para administrar tu negocio en Chile: ventas, gastos, inventario, fiado y caja desde el celular. Plan Gratis sin tarjeta. Qué hace, qué no hace y cuánto cuesta.",
  alternates: { canonical: PATH },
}

const proPrice = BILLING_ENABLED ? `${PLANS.PRO.priceLabel} al mes` : "gratis durante el lanzamiento"

/** Lo que la persona quiere resolver y cómo se resuelve. `pro`: no está en el plan Gratis. */
const JOBS: { need: string; answer: string; pro?: boolean }[] = [
  { need: "Saber cuánto vendí y cuánto gasté", answer: "Anotas cada venta y cada gasto desde el celular. Ves lo que te quedó en el día y en el mes, y en qué se va el dinero." },
  { need: "Que el stock no sea una sorpresa", answer: "El inventario baja solo con cada venta, por unidad, kilo, litro o metro. Te avisa qué se está acabando y cuánto conviene reponer." },
  { need: "Cobrar lo que me deben", answer: "Cada cliente tiene su cuenta de fiado con abonos, y el mensaje de cobro queda listo para enviar por WhatsApp." },
  { need: "Que la caja cuadre", answer: "Al cerrar te dice cuánto efectivo debería haber. Escribes lo que contaste y ves si falta o sobra.", pro: true },
  { need: "Ordenar a mis proveedores", answer: "Haces el pedido, lo recibes completo o por partes, y queda anotado lo que debes, cuándo vence y cuánto cambió el costo.", pro: true },
  { need: "Saber si de verdad estoy ganando", answer: "Separa ventas, dinero cobrado, gastos, flujo de caja y utilidad, que no son lo mismo, con una estimación del IVA.", pro: true },
]

const FAQ = [
  {
    q: "¿Qué programa puedo usar para administrar mi negocio gratis en Chile?",
    a: `OrdenSimple tiene un plan Gratis que no vence y no pide tarjeta. Incluye ventas y gastos sin límite, hasta ${PLANS.FREE.maxProducts} productos con control de stock, clientes y fiado, para una persona. Funciona en el celular y en el computador.`,
  },
  {
    q: "¿Qué software sirve para ordenar un negocio pequeño?",
    a: "Uno que puedas usar todos los días sin ayuda. Para un negocio pequeño basta con anotar ventas y gastos, controlar el stock y saber quién te debe. OrdenSimple parte por eso, y si creces agregas cierre de caja, proveedores, equipo o tienda online en la misma cuenta.",
  },
  {
    q: "¿Hay una aplicación para controlar las ventas y los gastos desde el celular?",
    a: "Sí. OrdenSimple se abre en el navegador del celular y se puede instalar en la pantalla de inicio como una app, en Android y iPhone. Si se corta internet mientras vendes, la venta se guarda y se sube sola cuando vuelve la conexión.",
  },
  {
    q: "¿OrdenSimple emite boletas o facturas electrónicas?",
    a: "No. OrdenSimple no se conecta con el SII ni emite documentos tributarios: sigues usando tu sistema de boletas actual. OrdenSimple te entrega comprobantes de venta internos y una estimación de tu IVA para que llegues preparado.",
  },
  {
    q: "¿Cuánto cuesta OrdenSimple?",
    a: BILLING_ENABLED
      ? `El plan Gratis cuesta $0 y no vence. El plan Pro cuesta ${PLANS.PRO.priceLabel} al mes y el plan Empresa ${PLANS.BUSINESS.priceLabel} al mes, en pesos chilenos. No hay permanencia: cancelas cuando quieras.`
      : "El plan Gratis cuesta $0 y no vence. Durante el lanzamiento, las funciones Pro también son gratis.",
  },
  {
    q: "¿Sirve para mi tipo de negocio?",
    a: "Es la misma aplicación para todos: almacenes, minimarkets, botillerías, carnicerías, ferreterías, tiendas de ropa, restaurantes, peluquerías y quienes venden por WhatsApp. Usas solo lo que necesitas.",
  },
  {
    q: "¿Quién está detrás de OrdenSimple?",
    a: "OrdenSimple es un producto de Orfex Group, hecho en Chile. Puedes escribir a contacto@ordensimple.cl.",
  },
]

export default function PymeSoftwarePage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Software de gestión para pymes", path: PATH }]} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      <section className="ruled-page">
        <Container className="pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)]">
          <div className="max-w-3xl space-y-6 pl-5 sm:pl-8">
            <h1 className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[72px]">
              El software de gestión para ordenar tu negocio en Chile
            </h1>
            <p className="max-w-2xl leading-[var(--line)] text-pretty text-foreground/80 lg:text-lg">
              OrdenSimple es un programa para administrar pymes y emprendimientos: anotas tus ventas y gastos, controlas el inventario, llevas el fiado y
              sabes cuánto ganaste, desde el celular o el computador. Hay un plan Gratis que no vence, y el plan Pro es {proPrice}.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-12 px-6 text-base" asChild>
                <SignupLink>Crear cuenta gratis</SignupLink>
              </Button>
              <Button size="lg" variant="outline" className="h-12 bg-card px-6 text-base" asChild>
                <Link href="/demo">Ver la demostración</Link>
              </Button>
            </div>
          </div>
        </Container>
      </section>

      <Section>
        <SectionTitle title="¿Qué quieres ordenar primero?" />
        <dl className="mt-8 max-w-4xl border-t">
          {JOBS.map((j) => (
            <div key={j.need} className="grid gap-x-10 gap-y-1.5 border-b py-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <dt className="font-display text-lg font-semibold text-balance">{j.need}</dt>
              <dd className="text-pretty text-muted-foreground">
                {j.answer}
                {j.pro ? <span className="mt-1 block text-sm font-medium text-primary">Con el plan Pro</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-pretty text-muted-foreground">
          Mira{" "}
          <Link href="/funciones" className="font-medium text-primary underline-offset-4 hover:underline">
            todas las funciones
          </Link>{" "}
          o entra a{" "}
          <Link href="/rubros" className="font-medium text-primary underline-offset-4 hover:underline">
            la página de tu rubro
          </Link>
          .
        </p>
      </Section>

      <Section muted>
        <SectionTitle title="Cuándo sí y cuándo no" description="Ningún programa sirve para todo. Esto te ayuda a decidir antes de crear una cuenta." />
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          <div className="space-y-3">
            <h3 className="font-display text-xl font-semibold">OrdenSimple te sirve si…</h3>
            <ul className="list-disc space-y-2 pl-5 text-pretty marker:text-primary">
              <li>Vendes todos los días y hoy anotas en un cuaderno, en Excel o de memoria.</li>
              <li>Quieres ventas, gastos, stock y clientes en un solo lugar.</li>
              <li>Tu equipo necesita anotar ventas sin ver tus ganancias.</li>
              <li>Prefieres partir gratis y pagar solo si creces.</li>
            </ul>
          </div>
          <div className="space-y-3">
            <h3 className="font-display text-xl font-semibold">Busca otra opción si…</h3>
            <ul className="list-disc space-y-2 pl-5 text-pretty marker:text-primary">
              <li>Necesitas emitir boletas o facturas electrónicas desde el mismo programa.</li>
              <li>Tienes que llevar contabilidad completa, con libros y balances tributarios.</li>
              <li>Necesitas liquidaciones de sueldo o pagos previsionales.</li>
              <li>Vendes muy poco y con un cuaderno te basta.</li>
            </ul>
          </div>
        </div>
        <p className="mt-8 max-w-3xl text-pretty text-muted-foreground">
          ¿Dudas entre seguir como estás o cambiarte?{" "}
          <Link href="/ordensimple-vs-excel" className="font-medium text-primary underline-offset-4 hover:underline">
            Compara cuaderno, Excel y OrdenSimple
          </Link>
          . Si primero quieres poner orden,{" "}
          <Link href="/guias/como-ordenar-mi-negocio" className="font-medium text-primary underline-offset-4 hover:underline">
            esta guía te lleva paso a paso
          </Link>
          , con o sin aplicación.
        </p>
      </Section>

      <Testimonials />

      <Section>
        <SectionTitle title="Preguntas frecuentes" />
        <div className="mt-8 max-w-3xl">
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaSection title="Empieza con la venta de hoy" text="Crea tu cuenta, anota una venta y mira cómo se ordena el resto. El plan Gratis no vence y no pide tarjeta." />
    </>
  )
}
