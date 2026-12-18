import type { Metadata } from "next"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import Link from "next/link"
import { ChefHat, ClipboardList, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ComandasPreview } from "@/components/landing/comandas-preview"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { BILLING_ENABLED, PLANS } from "@/lib/plans"
import { formatMoney } from "@/lib/currency"
import { SignupLink } from "@/components/landing/signup-link"

export const metadata: Metadata = {
  title: "Sistema de comandas para restaurantes y cafés",
  description:
    "Comandas por mesa desde el celular, pantalla para la cocina y cobro que queda como venta. Para restaurantes, cafés, sangucherías y carros de comida.",
  alternates: { canonical: "/restaurantes" },
}

const STEPS = [
  {
    icon: ClipboardList,
    title: "El garzón anota",
    text: "Abre la comanda de la mesa y toca los platos. Con notas como “sin mayo” o “bien cocido”.",
  },
  {
    icon: ChefHat,
    title: "La cocina lo ve de inmediato",
    text: "Toca “Enviar a cocina” y el pedido aparece en la pantalla de la cocina. Sin papeles ni confusiones.",
  },
  {
    icon: Wallet,
    title: "Cobras y queda anotado",
    text: "Al cobrar queda como venta: descuenta stock, suma a la caja y a tus reportes.",
  },
]

const DETAILS = [
  "Tus mesas, las que quieras (hasta 200), más barra, terraza, para llevar o delivery",
  "Ves qué mesas están ocupadas, hace cuánto se abrieron y cuánto lleva cada una",
  "La cocina ve lo que espera hace más de 15 minutos en amarillo y en rojo a los 25",
  "Si la mesa pide algo más, a la cocina le llega solo lo nuevo",
  "Aviso con sonido cuando entra un pedido y modo pantalla completa para una tablet",
  "Cobra en efectivo, débito, crédito, transferencia o fiado",
  "Funciona en el celular, tablet o computador que ya tienes: no compras nada",
  "Tu equipo con su propia cuenta: garzones y cocina, hasta 20 personas en Pro",
]

const FAQ = [
  {
    q: "¿Necesito comprar una tablet o una impresora?",
    a: "No. Funciona en cualquier celular, tablet o computador con internet. La cocina puede usar un celular viejo o una tablet en pantalla completa.",
  },
  {
    q: "¿Cómo activo las comandas?",
    a: "En Configuración marca el rubro “Restaurante, café o comida” (o escribe el tuyo, como sanguchería o pizzería). Con el plan Pro aparecen Comandas y Cocina en el menú, y ahí mismo eliges cuántas mesas tienes.",
  },
  {
    q: "¿Los garzones ven cuánto gano?",
    a: "No. Tus trabajadores pueden abrir comandas, enviar a cocina y cobrar, pero no ven tus ganancias ni tus reportes.",
  },
  {
    q: "¿Qué pasa con las ventas de las comandas?",
    a: "Cada comanda cobrada queda como una venta normal, con sus productos: se descuenta el stock, se suma al cierre de caja y aparece en tus reportes y en el resumen de los lunes.",
  },
]

export default function RestaurantsPage() {
  const price = PLANS.PRO.monthlyPrice
  return (
    <>
      <Breadcrumbs items={[{ name: "Rubros", path: "/rubros" }, { name: "Restaurantes", path: "/restaurantes" }]} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }}
      />
      <section className="ruled-page">
        <Container className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 pt-[calc(var(--line)*2)] pb-[calc(var(--line)*2)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6 pl-5 sm:pl-8">
            <h1 className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight text-balance sm:text-6xl sm:leading-[72px]">
              Comandas y cocina para tu restaurante
            </h1>
            <p className="max-w-xl text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">
              El garzón anota desde el celular, la cocina ve el pedido en su pantalla y al cobrar queda todo anotado. Para restaurantes,
              cafés, sangucherías y carros de comida.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-12 px-6 text-base" asChild>
                <SignupLink inApp="/dashboard/comandas" loggedInLabel="Ir a mis comandas">Crear mi cuenta gratis</SignupLink>
              </Button>
              <Button size="lg" variant="outline" className="h-12 bg-card px-6 text-base" asChild>
                <Link href="/precios">Ver el plan Pro</Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Las comandas son parte del plan Pro
              {BILLING_ENABLED && price ? ` (${formatMoney(price, "CLP")} al mes, cancelas cuando quieras)` : ""}.
            </p>
          </div>
          <ComandasPreview />
        </Container>
      </section>

      <Section>
        <SectionTitle title="Así de simple, en tres pasos" description="Del pedido al cobro, la comanda pasa por tres manos." />
        {/* Las comandas cuelgan del riel de la cocina, en el orden en que pasan. */}
        <div className="relative mt-12">
          <div aria-hidden className="absolute inset-x-0 top-0 hidden h-2 rounded-full bg-gradient-to-b from-[#c9cfcc] to-[#8f9894] shadow-inner md:block" />
          <ol className="grid gap-6 md:grid-cols-3 md:gap-8 md:pt-1">
            {STEPS.map((s, i) => (
              <li key={s.title} className={i === 1 ? "md:rotate-1" : i === 2 ? "md:-rotate-[0.6deg]" : "md:-rotate-1"}>
                <div className="receipt-edge bg-[#fbfaf6] px-6 pt-5 pb-9 text-[#13201c] drop-shadow-[0_14px_22px_rgb(0_40_30/0.12)] dark:bg-card dark:text-foreground">
                  <div className="flex items-center justify-between border-b border-dashed border-current/25 pb-3 font-mono text-xs">
                    <span>Paso {i + 1}</span>
                    <s.icon className="size-4 text-[#007653]" aria-hidden />
                  </div>
                  <h2 className="mt-4 font-display text-xl font-semibold">{s.title}</h2>
                  <p className="mt-2 text-pretty text-[15px] opacity-75">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section muted>
        <div className="grid gap-10 md:grid-cols-[17rem_1fr] md:gap-12">
          <div className="space-y-3">
            <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Hecho para el ritmo de un local</h2>
            <p className="text-pretty text-muted-foreground">Y todo lo demás de OrdenSimple: caja, gastos, inventario y cuánto ganas de verdad.</p>
          </div>
          <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {DETAILS.map((d) => (
              <li key={d} className="flex gap-2.5 text-[15px] text-pretty">
                <span className="mt-[0.6rem] h-px w-3 shrink-0 bg-primary" aria-hidden />
                {d}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-16">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Preguntas de restaurantes</h2>
          <div>
          <FaqList items={FAQ} />
          </div>
        </div>
      </Section>

      <CtaSection title="Ordena tu local desde hoy" text="Crea tu cuenta gratis, marca tu rubro y prueba las comandas con tus mesas." />
    </>
  )
}
