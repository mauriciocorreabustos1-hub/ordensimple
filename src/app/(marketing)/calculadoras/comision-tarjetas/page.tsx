import type { Metadata } from "next"
import { CardFeeCalculator } from "@/components/tools/card-fee-calculator"
import { CalculatorPage, Formula, GuideSection } from "@/components/landing/calculator-page"
import { formatMoney } from "@/lib/currency"
import { cardFee } from "@/lib/public-calculators"

export const metadata: Metadata = {
  title: "Calculadora de comisión de tarjetas",
  description: "Calcula cuánto te descuenta la máquina de tarjetas en cada pago con débito o crédito, con el IVA de la comisión, y cuánto te llega.",
  alternates: { canonical: "/calculadoras/comision-tarjetas" },
}

const FAQ = [
  {
    q: "¿Cómo se calcula la comisión de la máquina de tarjetas?",
    a: "Multiplica el pago por el porcentaje de comisión de tu proveedor y, si la comisión lleva IVA, súmale el 19 % de esa comisión. Ejemplo: en un pago de $20.000 con 2,5 % de comisión, la comisión es $500, el IVA $95 y te llegan $19.405.",
  },
  {
    q: "¿La comisión lleva IVA?",
    a: "En Chile la comisión es un servicio y normalmente se le suma el 19 % de IVA. El IVA se calcula sobre la comisión, no sobre la venta. Revisa el detalle de tus abonos o tu contrato.",
  },
  {
    q: "¿Cuánto cobra la máquina de tarjetas?",
    a: "Depende del proveedor, del plan y de si el pago es con débito o crédito; el crédito suele costar más. Usa la tasa que aparece en tu contrato o en el detalle de tus abonos.",
  },
  {
    q: "¿Cómo afecta la comisión a mi ganancia?",
    a: "La comisión sale de lo que te queda de cada venta. Si tu margen es 25 % y la comisión con IVA es 3 %, en las ventas con tarjeta te quedan 22 puntos. Por eso conviene considerarla al fijar tus precios.",
  },
  {
    q: "¿Cómo llevo la cuenta de las comisiones?",
    a: "En OrdenSimple anotas la comisión de tu máquina una vez y se descuenta sola de lo que te queda en Inicio y en los Reportes, según cuánto vendiste con débito y crédito.",
  },
]

const CASES: [number, number][] = [
  [5_000, 1.5],
  [10_000, 2.5],
  [20_000, 2.5],
  [50_000, 2.5],
  [50_000, 3],
  [100_000, 3],
]

export default function CardFeeCalculatorPage() {
  return (
    <CalculatorPage
      current="/calculadoras/comision-tarjetas"
      title="Calculadora de comisión de tarjetas"
      description="Escribe el monto y la comisión de tu máquina: te decimos cuánto te descuentan y cuánto te llega."
      updated="2026-12-05"
      answer={
        <p>
          La máquina de tarjetas te descuenta su comisión más el IVA de esa comisión: <strong>Descuento = Pago × comisión × 1,19</strong>. Con un pago de
          $20.000 y 2,5 % de comisión, te descuentan <strong>$595</strong> ($500 de comisión y $95 de IVA) y te llegan <strong>$19.405</strong>, casi un 3 %
          menos. La tasa depende de tu proveedor y de si es débito o crédito.
        </p>
      }
      calculator={<CardFeeCalculator />}
      examples={{
        caption: "Ejemplos: cuánto te llega según el pago y la comisión",
        head: ["Pago", "Comisión", "Te descuentan (con IVA)", "Te llega"],
        rows: CASES.map(([amount, rate]) => {
          const r = cardFee(amount, rate, true)
          return [formatMoney(amount), `${rate.toLocaleString("es-CL")} %`, formatMoney(r.discount), formatMoney(r.received)]
        }),
        note: "Calculado con IVA sobre la comisión. Tasas de ejemplo: usa la de tu contrato.",
      }}
      faq={FAQ}
    >
      <GuideSection title="¿Cómo se calcula?">
        <p>Primero la comisión sobre el pago y, si corresponde, el IVA sobre esa comisión:</p>
        <Formula>Comisión = Pago × % de comisión</Formula>
        <Formula>Te llega = Pago − Comisión − IVA de la comisión</Formula>
        <p>
          Ejemplo: un pago de <strong>$50.000</strong> con <strong>3 %</strong>: comisión $1.500, IVA $285, te llegan <strong>$48.215</strong>.
        </p>
      </GuideSection>

      <GuideSection title="Por qué importa">
        <p>
          Si vendes $3.000.000 al mes con tarjeta y la comisión con IVA es cerca de 3 %, son unos $90.000 al mes que no llegan a tu cuenta. Es un gasto que
          muchos negocios no anotan, y por eso creen que ganan más de lo que ganan.
        </p>
      </GuideSection>
    </CalculatorPage>
  )
}
