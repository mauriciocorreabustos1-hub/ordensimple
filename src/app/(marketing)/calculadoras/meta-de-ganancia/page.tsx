import type { Metadata } from "next"
import Link from "next/link"
import { GoalCalculator } from "@/components/tools/goal-calculator"
import { CalculatorPage, Formula, GuideSection } from "@/components/landing/calculator-page"
import { formatMoney } from "@/lib/currency"

export const metadata: Metadata = {
  title: "¿Cuánto tengo que vender al mes? Calculadora",
  description:
    "Calcula gratis cuánto vender al mes, a la semana y al día para ganar lo que quieres. Fórmula, ejemplos en pesos y calculadora con tus números.",
  alternates: { canonical: "/calculadoras/meta-de-ganancia" },
}

// Ejemplos ya calculados: Ventas = (Ganancia + Gastos fijos) ÷ Margen.
const EXAMPLES: [number, number, number][] = [
  [500_000, 300_000, 30],
  [800_000, 400_000, 30],
  [1_000_000, 500_000, 20],
  [1_000_000, 500_000, 30],
  [1_000_000, 500_000, 40],
  [2_000_000, 800_000, 30],
]

const FAQ = [
  {
    q: "¿Cuánto tengo que vender para ganar lo que quiero?",
    a: "Suma la ganancia que quieres y tus gastos fijos del mes, y divide por tu margen. Ventas necesarias = (Ganancia + Gastos fijos) ÷ Margen. Con $1.000.000 de ganancia, $500.000 de gastos fijos y 30 % de margen, necesitas vender $5.000.000 al mes.",
  },
  {
    q: "¿Cuánto tengo que vender al día?",
    a: "Divide las ventas del mes por los días que abres. Si necesitas $5.000.000 al mes y abres 30 días, son unos $166.667 diarios; si abres 26 días, unos $192.308.",
  },
  {
    q: "¿Qué margen uso si no lo sé?",
    a: "El margen es lo que te queda de cada venta después de pagar la mercadería: si vendes a $1.000 algo que te costó $700, tu margen es 30 %. Si vendes muchos productos, usa un promedio. Mientras más bajo el margen, más tienes que vender para llegar a la misma meta.",
  },
  {
    q: "¿Mi sueldo va en los gastos fijos?",
    a: "Si quieres sacar un sueldo fijo, inclúyelo en los gastos fijos y deja la ganancia para lo que sobra. Si lo que quieres es saber cuánto vender para que te quede un monto, ponlo como ganancia. Lo importante es no contarlo dos veces.",
  },
  {
    q: "¿Calculo con IVA o sin IVA?",
    a: "Si tus precios incluyen IVA, el 19 % no es tuyo: calcula el margen y la meta con montos netos (sin IVA) y, si quieres la meta con IVA, multiplica las ventas necesarias por 1,19 al final.",
  },
]

export default function GoalCalculatorPage() {
  return (
    <CalculatorPage
      current="/calculadoras/meta-de-ganancia"
      title="¿Cuánto tengo que vender para ganar lo que quiero?"
      description="Escribe tu meta de ganancia del mes y te decimos cuánto vender al mes, a la semana y al día."
      updated="2026-12-05"
      answer={
        <p>
          Para saber cuánto tienes que vender, suma la ganancia que quieres y tus gastos fijos del mes, y divide por tu margen:{" "}
          <strong>Ventas = (Ganancia + Gastos fijos) ÷ Margen</strong>. Por ejemplo, para ganar $1.000.000 con $500.000 de gastos fijos y un margen del
          30 %, necesitas vender <strong>$5.000.000 al mes</strong>: unos $1.166.667 a la semana o $166.667 al día si abres los 30 días. El margen pesa
          mucho: con 20 % tendrías que vender $7.500.000, y con 40 %, $3.750.000. Usa la calculadora con tus propios números.
        </p>
      }
      examples={{
        caption: "Ejemplos: cuánto vender según tu meta",
        head: ["Ganancia que quieres", "Gastos fijos", "Margen", "Ventas al mes", "Al día (30 días)"],
        rows: EXAMPLES.map(([goal, fixed, margin]) => {
          const sales = Math.round((goal + fixed) / (margin / 100))
          return [formatMoney(goal), formatMoney(fixed), `${margin} %`, formatMoney(sales), formatMoney(Math.round(sales / 30))]
        }),
        note: "Mismo cálculo de la calculadora. Fíjate cómo cambia la meta según el margen: con 20 % hay que vender el doble que con 40 %.",
      }}
      faq={FAQ}
      calculator={
        <GoalCalculator
          currency="CLP"
          canSave={false}
          showProgress={false}
          monthSales={0}
          monthLabel=""
          daysInMonth={30}
          dayOfMonth={1}
          defaults={{
            targetProfit: 1_000_000,
            marginPct: 30,
            fixedCosts: 500_000,
            marginFromData: false,
          }}
        />
      }
    >
      <GuideSection title="¿Cómo se calcula?">
        <p>
          Tus ventas tienen que alcanzar para dos cosas: pagar los gastos fijos del mes y dejarte la ganancia que
          quieres. Como de cada venta solo te queda una parte (tu margen), se divide por ese margen:
        </p>
        <Formula>Ventas necesarias = (Ganancia que quieres + Gastos fijos) ÷ Margen</Formula>
        <p>
          Ejemplo: quieres ganar <strong>$1.000.000</strong> al mes, tus gastos fijos son <strong>$500.000</strong> y de
          cada venta te queda el <strong>30%</strong>.
        </p>
        <Formula>($1.000.000 + $500.000) ÷ 0,3 = $5.000.000 al mes</Formula>
        <p>
          Si abres los 30 días, eso son unos <strong>$166.667 diarios</strong>. Una meta del día es mucho más fácil de
          seguir que una del mes.
        </p>
      </GuideSection>

      <GuideSection title="¿Qué es el margen?">
        <p>
          Es la parte de cada venta que te queda después de pagar la mercadería. Si vendes a $1.000 algo que te costó
          $700, te quedan $300: tu margen es del 30%. Si no lo sabes, la{" "}
          <Link href="/calculadoras/precio-de-venta" className="text-primary underline-offset-4 hover:underline">
            calculadora de precio de venta
          </Link>{" "}
          te ayuda a entenderlo.
        </p>
      </GuideSection>

      <GuideSection title="Consejos para llegar a tu meta">
        <ul>
          <li>Anota tus ventas todos los días para saber cuánto te falta.</li>
          <li>Si vas atrasado a mitad de mes, todavía puedes ajustar: ofertas, nuevos productos o más horario.</li>
          <li>Revisa los gastos fijos: bajar $50.000 de gastos es tan bueno como vender bastante más.</li>
        </ul>
      </GuideSection>
    </CalculatorPage>
  )
}
