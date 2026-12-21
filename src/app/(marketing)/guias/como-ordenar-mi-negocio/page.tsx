import type { Metadata } from "next"
import Link from "next/link"
import { Formula, GuideSection } from "@/components/landing/calculator-page"
import { GuidePage } from "@/components/landing/guide-page"

const HREF = "/guias/como-ordenar-mi-negocio"
const link = "font-medium text-primary underline-offset-4 hover:underline"

export const metadata: Metadata = {
  title: "Cómo ordenar mi negocio en 7 días, paso a paso",
  description: "Plan simple para ordenar un negocio pequeño en una semana: separar el dinero, anotar ventas y gastos, contar el stock, cobrar el fiado y revisar cada lunes.",
  alternates: { canonical: HREF },
}

export default function OrderGuidePage() {
  return (
    <GuidePage
      href={HREF}
      title="Cómo ordenar mi negocio en 7 días"
      description="No hace falta ordenar todo de una vez. Con una tarea corta al día, en una semana sabes cuánto vendes, cuánto gastas, qué tienes y quién te debe."
      updated="20 de diciembre de 2026"
      readingMinutes={6}
    >
      <GuideSection title="Lo primero: qué significa tener el negocio en orden">
        <p>Un negocio está en orden cuando puedes responder estas cinco preguntas sin adivinar:</p>
        <ul>
          <li>¿Cuánto vendí ayer y cuánto llevo en el mes?</li>
          <li>¿Cuánto de eso ya entró, y cuánto me deben?</li>
          <li>¿Cuánto gasté y en qué?</li>
          <li>¿Qué productos se están acabando?</li>
          <li>¿Cuánto gané después de pagar todo?</li>
        </ul>
        <p>El plan que sigue apunta a eso. Sirve con cuaderno, con una planilla o con una aplicación.</p>
      </GuideSection>

      <GuideSection title="Día 1: separa tu dinero del dinero del negocio">
        <p>
          Usa una cuenta o al menos una caja distinta para el negocio, y fija cuánto te pagas al mes. Mientras todo esté mezclado, ninguna cuenta te va a
          cuadrar. Aquí explicamos{" "}
          <Link href="/guias/como-separar-el-dinero-del-negocio" className={link}>
            cómo separar el dinero del negocio y el personal
          </Link>
          .
        </p>
      </GuideSection>

      <GuideSection title="Día 2: anota todas las ventas">
        <p>
          Todas, también las chicas y las fiadas. De cada una basta con tres datos: qué se vendió, en cuánto y cómo te pagaron. Anótala en el momento: lo
          que se deja para la noche se olvida.
        </p>
      </GuideSection>

      <GuideSection title="Día 3: anota los gastos y agrúpalos">
        <p>Con seis grupos alcanza: mercadería, arriendo, sueldos, cuentas básicas, transporte y otros. Guarda las facturas, porque su IVA se descuenta.</p>
        <Formula>Lo que quedó = Lo que entró − Lo que salió</Formula>
        <p>
          Ejemplo: en el día entraron $180.000 y pagaste $65.000 de mercadería y $12.000 de transporte. Te quedaron <strong>$103.000</strong>. Todavía no es
          tu ganancia: falta la parte del arriendo, los sueldos y el IVA.
        </p>
      </GuideSection>

      <GuideSection title="Día 4: cuenta el stock de lo que más se vende">
        <p>
          No cuentes todo el local. Parte por los 20 productos que más se mueven y anota cuánto hay y desde qué cantidad tienes que reponer. La guía para{" "}
          <Link href="/guias/como-controlar-el-inventario" className={link}>
            controlar el inventario
          </Link>{" "}
          muestra la cuenta completa, con mermas y vencimientos.
        </p>
      </GuideSection>

      <GuideSection title="Día 5: haz la lista de lo que te deben y lo que debes">
        <p>
          En una lista van los clientes con fiado, el monto y hace cuántos días. En otra, los proveedores y la fecha en que vence cada pago. Cobra primero lo
          más antiguo: mientras más pasa el tiempo, más difícil es recuperarlo. Te puede servir{" "}
          <Link href="/guias/como-llevar-el-fiado" className={link}>
            cómo llevar el fiado sin perder dinero
          </Link>
          .
        </p>
      </GuideSection>

      <GuideSection title="Día 6: cierra la caja">
        <p>
          Al terminar el día, compara el efectivo que debería haber con el que contaste. Si lo haces todos los días, una diferencia se encuentra en minutos.
          Aquí está el{" "}
          <Link href="/guias/como-hacer-el-cierre-de-caja" className={link}>
            cierre de caja paso a paso
          </Link>
          .
        </p>
      </GuideSection>

      <GuideSection title="Día 7: revisa la semana y repite">
        <p>Elige un día fijo, por ejemplo el lunes en la mañana, y mira cuatro cosas:</p>
        <ul>
          <li>Si vendiste más o menos que la semana anterior.</li>
          <li>Cuál fue el gasto más grande y si se puede bajar.</li>
          <li>Qué hay que comprar antes del fin de semana.</li>
          <li>A quién hay que cobrarle.</li>
        </ul>
        <p>
          Con un mes de datos ya puedes{" "}
          <Link href="/guias/como-calcular-la-ganancia-de-tu-negocio" className={link}>
            calcular la ganancia de tu negocio
          </Link>{" "}
          y decidir con números.
        </p>
      </GuideSection>

      <GuideSection title="¿Cuaderno, Excel o una aplicación?">
        <p>
          El cuaderno sirve para partir hoy mismo. Excel ayuda si te gusta armar tus cuentas en el computador. Una aplicación conviene cuando vendes todos los
          días, llevas fiado y stock, o anota más de una persona, porque suma y descuenta sola.
        </p>
        <p>
          OrdenSimple cubre estos siete pasos en un solo lugar y tiene un plan Gratis sin fecha de término; el cierre de caja y los proveedores son del plan
          Pro. Puedes ver{" "}
          <Link href="/software-de-gestion-para-pymes" className={link}>
            qué hace y qué no hace
          </Link>{" "}
          antes de crear una cuenta.
        </p>
      </GuideSection>
    </GuidePage>
  )
}
