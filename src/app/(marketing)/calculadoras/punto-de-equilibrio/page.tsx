import type { Metadata } from "next"
import { BreakEvenCalculator } from "@/components/tools/break-even-calculator"
import { CalculatorPage, Formula, GuideSection } from "@/components/landing/calculator-page"
import { formatMoney } from "@/lib/currency"

export const metadata: Metadata = {
  title: "Punto de equilibrio: calculadora con ejemplos",
  description:
    "Calcula gratis cuánto tienes que vender al mes y al día para no perder dinero. Fórmula del punto de equilibrio explicada con ejemplos.",
  alternates: { canonical: "/calculadoras/punto-de-equilibrio" },
}

export default function BreakEvenCalculatorPage() {
  return (
    <CalculatorPage
      current="/calculadoras/punto-de-equilibrio"
      title="Calculadora de punto de equilibrio"
      description="Descubre cuántas unidades tienes que vender al mes para cubrir todos tus gastos y empezar a ganar."
      updated="2026-12-05"
      answer={
        <p>
          El punto de equilibrio es lo que tienes que vender para no perder ni ganar: <strong>Gastos fijos ÷ (Precio − Costo)</strong> en unidades, o{" "}
          <strong>Gastos fijos ÷ Margen</strong> en pesos. Con $600.000 de gastos fijos y un margen del 30 %, necesitas vender{" "}
          <strong>$2.000.000 al mes</strong>, unos $66.667 al día, solo para cubrir los gastos.
        </p>
      }
      examples={{
        caption: "Ejemplos: cuánto vender para no perder",
        head: ["Gastos fijos al mes", "Margen", "Ventas para no perder", "Al día (30 días)"],
        rows: ([[300_000, 30], [600_000, 20], [600_000, 30], [600_000, 40], [1_000_000, 30], [1_500_000, 35]] as const).map(([fixed, m]) => {
          const sales = Math.round(fixed / (m / 100))
          return [formatMoney(fixed), `${m} %`, formatMoney(sales), formatMoney(Math.round(sales / 30))]
        }),
        note: "Todo lo que vendas sobre estas cifras ya es ganancia.",
      }}
      faq={[
        {
          q: "¿Cómo se calcula el punto de equilibrio?",
          a: "En unidades: gastos fijos ÷ (precio − costo de cada unidad). En pesos: gastos fijos ÷ margen. Con $600.000 de gastos fijos y 30 % de margen son $2.000.000 al mes.",
        },
        {
          q: "¿Qué son los gastos fijos?",
          a: "Los que pagas aunque no vendas nada: arriendo, luz, agua, internet, sueldos (incluido el tuyo), contador y patente. La mercadería no va aquí: ya está en el costo de cada producto.",
        },
        {
          q: "¿Y si vendo muchos productos distintos?",
          a: "Usa tu margen promedio: si de cada $1.000 que vendes te quedan $300, tu margen es 30 % y el punto de equilibrio es gastos fijos ÷ 0,3.",
        },
        {
          q: "¿Qué hago si estoy bajo el punto de equilibrio?",
          a: "Tienes tres caminos: vender más, subir el margen (mejores precios o mejores costos) o bajar gastos fijos. Bajar $50.000 de gastos con 25 % de margen equivale a vender $200.000 menos al mes.",
        },
      ]}
      calculator={
        <BreakEvenCalculator
          currency="CLP"
          defaults={{
            fixedCosts: 600_000,
            unitCost: 1_000,
            price: 1_500,
            fromData: false,
          }}
        />
      }
    >
      <GuideSection title="¿Qué es el punto de equilibrio?">
        <p>
          Es la cantidad que necesitas vender para que tus ventas paguen justo todos tus gastos: ni ganas ni pierdes.
          Todo lo que vendas por encima de ese punto es ganancia.
        </p>
      </GuideSection>

      <GuideSection title="¿Cómo se calcula?">
        <p>
          Primero ve cuánto te deja cada producto que vendes (precio menos costo). Después divide tus gastos fijos del
          mes por esa cantidad:
        </p>
        <Formula>Unidades para no perder = Gastos fijos ÷ (Precio − Costo)</Formula>
        <p>
          Ejemplo: tienes <strong>$600.000</strong> de gastos fijos al mes (arriendo, luz, sueldos). Vendes un producto
          a $1.500 que te cuesta $1.000, así que cada venta te deja <strong>$500</strong>.
        </p>
        <Formula>$600.000 ÷ $500 = 1.200 unidades al mes</Formula>
        <p>
          Eso son ventas por $1.800.000 al mes, o unas <strong>40 unidades al día</strong> si abres los 30 días, solo
          para no perder.
        </p>
      </GuideSection>

      <GuideSection title="¿Qué son los gastos fijos?">
        <p>Son los que pagas aunque no vendas nada:</p>
        <ul>
          <li>Arriendo del local.</li>
          <li>Luz, agua, gas e internet.</li>
          <li>Sueldos (incluido el tuyo).</li>
          <li>Contador, patente y otros pagos mensuales.</li>
        </ul>
        <p>La mercadería que compras para vender no va aquí: ya está en el costo de cada producto.</p>
      </GuideSection>

      <GuideSection title="¿Y si vendo muchos productos distintos?">
        <p>
          En un almacén nadie vende un solo producto. En ese caso usa el precio y costo promedio, o piensa en tu margen
          promedio: si de cada $1.000 que vendes te quedan $300, necesitas vender $600.000 ÷ 0,3 ={" "}
          <strong>$2.000.000</strong> al mes para cubrir $600.000 de gastos fijos. En OrdenSimple este cálculo se hace
          solo con tus ventas y productos reales.
        </p>
      </GuideSection>
    </CalculatorPage>
  )
}
