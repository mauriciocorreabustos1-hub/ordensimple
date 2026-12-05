import type { Metadata } from "next"
import Link from "next/link"
import { VatCalculator } from "@/components/tools/vat-calculator"
import { CalculatorPage, Formula, GuideSection } from "@/components/landing/calculator-page"
import { formatMoney } from "@/lib/currency"
import { addVat, splitGross } from "@/lib/public-calculators"

export const metadata: Metadata = {
  title: "Calculadora de IVA: agregar o quitar el 19 %",
  description: "Calcula gratis el IVA en Chile: quita el 19 % de un monto con IVA o agrégaselo a un neto. Con la fórmula correcta y ejemplos en pesos.",
  alternates: { canonical: "/calculadoras/iva" },
}

const FAQ = [
  {
    q: "¿Cómo saco el IVA de un precio?",
    a: "Divide el precio con IVA por 1,19 y obtienes el neto; la diferencia es el IVA. Ejemplo: $11.900 ÷ 1,19 = $10.000 netos, y el IVA es $1.900.",
  },
  {
    q: "¿Cuánto es el IVA en Chile?",
    a: "La tasa general del IVA en Chile es 19 %. Se aplica sobre el precio neto: un producto de $10.000 netos se vende a $11.900 con IVA.",
  },
  {
    q: "¿Por qué no restar el 19 % al total?",
    a: "Porque el 19 % se calcula sobre el neto, no sobre el total. Si a $11.900 le restas el 19 % te da $9.639, pero el neto real es $10.000. Lo correcto es dividir por 1,19.",
  },
  {
    q: "¿Qué es el precio neto?",
    a: "Es el precio sin IVA: lo que realmente vendiste. El IVA que cobras en tus ventas no es tuyo, lo declaras y pagas al SII cada mes en el Formulario 29, descontando el IVA de tus compras con factura.",
  },
  {
    q: "¿Cómo agrego el IVA a un neto?",
    a: "Multiplica el neto por 1,19. Ejemplo: $25.000 × 1,19 = $29.750 con IVA, de los cuales $4.750 son IVA.",
  },
]

const GROSS = [1_190, 5_000, 11_900, 20_000, 50_000, 100_000]

export default function VatCalculatorPage() {
  return (
    <CalculatorPage
      current="/calculadoras/iva"
      title="Calculadora de IVA en Chile"
      description="Quita el 19 % de IVA de un monto o agrégaselo a un precio neto, al tiro y con la fórmula correcta."
      updated="2026-12-05"
      answer={
        <p>
          Para <strong>quitar el IVA</strong> de un monto, divídelo por 1,19: <strong>Neto = Total ÷ 1,19</strong>. Para <strong>agregarlo</strong>,
          multiplica el neto por 1,19. Ejemplo: de $11.900 con IVA, el neto es <strong>$10.000</strong> y el IVA <strong>$1.900</strong>. No le restes el 19 % al
          total: daría $9.639, que está mal.
        </p>
      }
      calculator={<VatCalculator />}
      examples={{
        caption: "Ejemplos: el IVA de montos comunes",
        head: ["Total con IVA", "Neto", "IVA (19 %)"],
        rows: GROSS.map((g) => {
          const r = splitGross(g)
          return [formatMoney(g), formatMoney(r.net), formatMoney(r.vat)]
        }),
        note: `Al revés: ${formatMoney(10_000)} netos son ${formatMoney(addVat(10_000).gross)} con IVA. Montos redondeados al peso.`,
      }}
      faq={FAQ}
    >
      <GuideSection title="¿Cómo se quita el IVA?">
        <p>El IVA se calcula sobre el precio neto. Por eso, para sacarlo de un total que ya lo incluye, se divide por 1,19:</p>
        <Formula>Neto = Total con IVA ÷ 1,19</Formula>
        <Formula>IVA = Total con IVA − Neto</Formula>
        <p>
          Ejemplo: una venta de <strong>$23.800</strong> con IVA. $23.800 ÷ 1,19 = <strong>$20.000</strong> netos, y el IVA es <strong>$3.800</strong>.
        </p>
      </GuideSection>

      <GuideSection title="¿Cómo se agrega el IVA?">
        <Formula>Total con IVA = Neto × 1,19</Formula>
        <p>
          Si quieres cobrar <strong>$8.000</strong> netos por un servicio, tu precio con IVA es $8.000 × 1,19 = <strong>$9.520</strong>.
        </p>
      </GuideSection>

      <GuideSection title="El error más común">
        <p>
          Restarle el 19 % al total. Con $11.900 te daría $9.639, pero el neto real es $10.000: te equivocas en $361 por cada venta. Si fijas tus precios así,
          ganas menos de lo que crees. Para calcular a cuánto vender con IVA y ganar tu margen, usa la{" "}
          <Link href="/calculadoras/precio-de-venta" className="text-primary underline-offset-4 hover:underline">
            calculadora de precio de venta
          </Link>
          .
        </p>
      </GuideSection>
    </CalculatorPage>
  )
}
