import type { Metadata } from "next"
import { Formula, GuideSection } from "@/components/landing/calculator-page"
import { GuidePage } from "@/components/landing/guide-page"
import { SignupLink } from "@/components/landing/signup-link"

const HREF = "/guias/como-controlar-el-inventario"

export const metadata: Metadata = {
  title: "Cómo controlar el inventario de tu negocio",
  description:
    "Guía práctica para saber qué tienes, qué se vende y qué falta: stock mínimo, conteos, mermas y vencimientos, con ejemplos en pesos chilenos.",
  alternates: { canonical: HREF },
}

export default function InventoryGuidePage() {
  return (
    <GuidePage
      href={HREF}
      title="Cómo controlar el inventario de tu negocio"
      description="Cada producto en la bodega es dinero que ya pagaste. Controlar el inventario es saber dónde está ese dinero: qué se vende, qué falta y qué se está perdiendo."
      updated="28 de noviembre de 2026"
      readingMinutes={5}
    >
      <GuideSection title="¿Por qué controlar el inventario?">
        <p>Sin control, el inventario se descuadra de a poco y casi siempre por las mismas razones:</p>
        <ul>
          <li>Se acaba un producto que se vende todos los días y el cliente se va a otro lado.</li>
          <li>Se compra de más algo que se vende poco y queda meses en la bodega.</li>
          <li>Productos que vencen o se dañan y nadie lo anota.</li>
          <li>Diferencias que nadie sabe explicar: falta mercadería y no se sabe cuándo ni por qué.</li>
        </ul>
      </GuideSection>

      <GuideSection title="La cuenta del inventario">
        <p>Para cada producto, lo que deberías tener se calcula así:</p>
        <Formula>Stock = Lo que tenías + Lo que compraste − Lo que vendiste − Mermas</Formula>
        <p>
          Ejemplo: el lunes tenías 24 bebidas de 1,5 litros. El martes llegaron 48 y en la semana vendiste 55. Se rompieron
          2. Deberías tener <strong>15</strong>. Si cuentas y hay 12, faltan 3 que nadie anotó.
        </p>
      </GuideSection>

      <GuideSection title="Define un stock mínimo">
        <p>
          El stock mínimo es la cantidad a la que tienes que volver a pedir. Así no esperas a que se acabe. Una forma simple de
          calcularlo:
        </p>
        <Formula>Stock mínimo = Lo que vendes al día × Días que tarda en llegar el pedido + Un margen</Formula>
        <p>
          Si vendes 8 bebidas al día y el proveedor tarda 3 días, necesitas al menos 24 para no quedarte sin nada mientras llega
          el pedido. Con un margen de 6, tu mínimo es <strong>30</strong>: cuando quedan 30, pides.
        </p>
      </GuideSection>

      <GuideSection title="Cuenta seguido, pero no todo a la vez">
        <ul>
          <li><strong>Lo que más se vende, cada semana.</strong> Son pocos productos y son los que más dinero mueven.</li>
          <li><strong>El resto, una vez al mes.</strong> Puedes dividirlo por pasillo o por categoría.</li>
          <li><strong>Anota la diferencia al momento.</strong> Si faltan 3, ajústalo con una nota: “rotos”, “vencidos” o “sin explicación”.</li>
        </ul>
        <p>Si las diferencias “sin explicación” se repiten en los mismos productos, ahí tienes que poner atención.</p>
      </GuideSection>

      <GuideSection title="Mermas y vencimientos">
        <p>
          La merma es lo que se pierde: lo que vence, se rompe o se echa a perder. Es parte del negocio, pero hay que anotarla,
          porque sale de tu ganancia:
        </p>
        <Formula>Pérdida por merma = Unidades perdidas × Costo de cada una</Formula>
        <p>
          Si se vencen 10 yogures que te costaron $350 cada uno, perdiste <strong>$3.500</strong>. Para que pase menos, pon
          adelante lo que vence primero y revisa las fechas una vez por semana.
        </p>
      </GuideSection>

      <GuideSection title="Hazlo sin planillas">
        <p>
          En <SignupLink className="text-primary underline-offset-4 hover:underline">OrdenSimple</SignupLink> el stock se
          descuenta solo con cada venta y sube cuando registras una compra. Le pones a cada producto su stock mínimo y te avisa
          cuando queda poco. Puedes agregar productos con el código de barras, ajustar el stock cuando cuentas y ver qué está por
          vencer. Con el plan Pro, además, anotas las mermas con su motivo y ves cuánto te cuestan.
        </p>
      </GuideSection>
    </GuidePage>
  )
}
