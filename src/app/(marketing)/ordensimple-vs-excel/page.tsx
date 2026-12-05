import type { Metadata } from "next"
import Link from "next/link"
import { Check, Minus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { Container, CtaSection, FaqList, Section, SectionTitle } from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { BILLING_ENABLED, PLANS } from "@/lib/plans"

export const metadata: Metadata = {
  title: "OrdenSimple vs. Excel y cuaderno: qué conviene",
  description: "Comparación honesta para llevar las ventas de tu negocio: cuaderno, planilla Excel u OrdenSimple. Costos, tiempo, errores y cuándo conviene cada uno.",
  alternates: { canonical: "/ordensimple-vs-excel" },
}

type Mark = "si" | "no" | "parcial"
const ROWS: { what: string; cuaderno: [Mark, string]; excel: [Mark, string]; os: [Mark, string] }[] = [
  { what: "Costo", cuaderno: ["si", "Casi nada"], excel: ["si", "Gratis si ya lo tienes"], os: ["si", "Plan Gratis; Pro mensual"] },
  { what: "Anotar una venta", cuaderno: ["parcial", "Rápido, a mano"], excel: ["no", "Lento en el celular"], os: ["si", "Segundos, escaneando o con un toque"] },
  { what: "Saber cuánto vendiste hoy", cuaderno: ["no", "Sumando a mano"], excel: ["parcial", "Si armas las fórmulas"], os: ["si", "Al instante"] },
  { what: "Fiado y abonos por cliente", cuaderno: ["parcial", "Si la letra se entiende"], excel: ["parcial", "Una hoja por cliente"], os: ["si", "Con cobro por WhatsApp"] },
  { what: "Stock que baja solo", cuaderno: ["no", "No"], excel: ["no", "Solo a mano"], os: ["si", "Con aviso de stock bajo"] },
  { what: "Cierre de caja", cuaderno: ["parcial", "A mano"], excel: ["parcial", "Con una plantilla"], os: ["si", "Hecho solo (Pro)"] },
  { what: "Varias personas a la vez", cuaderno: ["no", "Uno solo"], excel: ["parcial", "Se pisan los cambios"], os: ["si", "Cada uno con su usuario (Pro)"] },
  { what: "Si se pierde o se moja", cuaderno: ["no", "Se pierde todo"], excel: ["parcial", "Si no tenías respaldo"], os: ["si", "Queda en la nube"] },
  { what: "Funciona sin internet", cuaderno: ["si", "Sí"], excel: ["si", "Sí"], os: ["parcial", "Guarda la venta y la sube al volver"] },
  { what: "Lo puedes adaptar a tu gusto", cuaderno: ["si", "Total"], excel: ["si", "Total"], os: ["parcial", "Lo que trae la app"] },
]

const ICON = {
  si: <Check className="size-4 text-success" aria-label="Sí" />,
  no: <X className="size-4 text-destructive" aria-label="No" />,
  parcial: <Minus className="size-4 text-warning" aria-label="En parte" />,
}

const FAQ = [
  {
    q: "¿Es mejor Excel o una app para llevar las ventas?",
    a: "Excel sirve si anotas pocas ventas, trabajas solo y te gusta armar tus fórmulas. Una app como OrdenSimple conviene cuando vendes todos los días, quieres anotar desde el celular, llevar fiado y stock, o trabajas con más personas.",
  },
  {
    q: "¿Puedo pasar mis productos de Excel a OrdenSimple?",
    a: "Sí. Puedes importar tu lista de productos desde una planilla, con nombre, precio, costo, stock y código de barras, sin escribirlos uno por uno.",
  },
  {
    q: "¿Puedo sacar mis datos de OrdenSimple a Excel?",
    a: "Sí. Con el plan Pro descargas tus ventas, gastos y resultados en Excel, y tus datos de la cuenta se pueden descargar cuando quieras.",
  },
  {
    q: "¿Cuánto cuesta OrdenSimple?",
    a: BILLING_ENABLED
      ? `Hay un plan Gratis que no vence (hasta ${PLANS.FREE.maxProducts} productos, para una persona) y el plan Pro por ${PLANS.PRO.priceLabel} al mes, con productos ilimitados y equipo.`
      : `Hay un plan Gratis que no vence (hasta ${PLANS.FREE.maxProducts} productos, para una persona). Durante el lanzamiento, las funciones Pro también son gratis.`,
  },
  {
    q: "¿Necesito saber de computación?",
    a: "No. Si usas WhatsApp, puedes usar OrdenSimple: anotas la venta, eliges cómo te pagaron y listo.",
  },
]

export default function VsExcelPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "OrdenSimple vs. Excel y cuaderno", path: "/ordensimple-vs-excel" }]} />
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
              Cuaderno, Excel u OrdenSimple: ¿qué te conviene?
            </h1>
            <p className="max-w-2xl text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">
              Los tres sirven para anotar ventas. La diferencia está en cuánto tiempo te toman, cuántos errores dejan pasar y qué tan rápido sabes cuánto
              ganaste. Aquí va una comparación honesta, incluido cuándo no necesitas una app.
            </p>
          </div>
        </Container>
      </section>

      <Section>
        <SectionTitle title="La comparación" />
        <div className="mt-8 overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium text-muted-foreground"></th>
                <th scope="col" className="px-4 py-3 font-semibold">Cuaderno</th>
                <th scope="col" className="px-4 py-3 font-semibold">Excel</th>
                <th scope="col" className="bg-primary/5 px-4 py-3 font-semibold text-primary">OrdenSimple</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ROWS.map((r) => (
                <tr key={r.what}>
                  <th scope="row" className="px-4 py-3 font-medium">
                    {r.what}
                  </th>
                  {[r.cuaderno, r.excel, r.os].map(([mark, text], i) => (
                    <td key={i} className={i === 2 ? "bg-primary/5 px-4 py-3" : "px-4 py-3"}>
                      <span className="flex items-start gap-2">
                        <span className="mt-0.5 shrink-0">{ICON[mark]}</span>
                        <span className="text-muted-foreground">{text}</span>
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section muted>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              title: "Sigue con el cuaderno si…",
              items: ["Vendes poco y casi siempre lo mismo", "Trabajas solo y no fías", "No necesitas saber cuánto ganaste al mes"],
            },
            {
              title: "Excel te sirve si…",
              items: ["Anotas las ventas al final del día en el computador", "Te gusta armar tus fórmulas y gráficos", "Nadie más necesita anotar al mismo tiempo"],
            },
            {
              title: "OrdenSimple conviene si…",
              items: ["Vendes todos los días y quieres anotar desde el celular", "Llevas fiado, stock o cierre de caja", "Trabajas con más personas o tienes tienda online"],
            },
          ].map((c) => (
            <div key={c.title} className="space-y-3 rounded-2xl border bg-card p-5">
              <h2 className="font-display text-xl font-semibold">{c.title}</h2>
              <ul className="space-y-2 text-sm text-pretty">
                {c.items.map((it) => (
                  <li key={it} className="flex gap-2.5">
                    <span className="mt-[0.55rem] h-px w-3 shrink-0 bg-primary" aria-hidden />
                    {it}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-8 max-w-3xl text-pretty text-muted-foreground">
          ¿Ya tienes tus productos en Excel? Los importas a OrdenSimple desde la planilla, sin escribirlos de nuevo. Y si después quieres tus números en
          Excel, con el plan Pro los descargas cuando quieras. Para hacer las cuentas sin instalar nada, prueba las{" "}
          <Link href="/calculadoras" className="font-medium text-primary underline-offset-4 hover:underline">
            calculadoras gratis
          </Link>
          .
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button size="lg" className="h-12 px-6 text-base" asChild>
            <SignupLink>Probar OrdenSimple gratis</SignupLink>
          </Button>
          <Button size="lg" variant="outline" className="h-12 bg-card px-6 text-base" asChild>
            <Link href="/demo">Ver la demostración</Link>
          </Button>
        </div>
      </Section>

      <Section>
        <SectionTitle title="Preguntas frecuentes" />
        <div className="mt-8 max-w-3xl">
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaSection title="Deja el cuaderno cuando estés listo" text="El plan Gratis no vence y no pide tarjeta. Si no te convence, sigues con tu cuaderno." />
    </>
  )
}
