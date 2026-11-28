import type { Metadata } from "next"
import { Formula, GuideSection } from "@/components/landing/calculator-page"
import { GuidePage } from "@/components/landing/guide-page"
import { SignupLink } from "@/components/landing/signup-link"

const HREF = "/guias/como-separar-el-dinero-del-negocio"

export const metadata: Metadata = {
  title: "Separar el dinero del negocio y el personal",
  description:
    "Si sacas de la caja para la casa sin anotarlo, nunca sabes cuánto gana tu negocio. Aprende a pagarte un sueldo y a anotar cada retiro.",
  alternates: { canonical: HREF },
}

export default function SeparateMoneyGuidePage() {
  return (
    <GuidePage
      href={HREF}
      title="Cómo separar el dinero del negocio y el personal"
      description="Es el error más común de quien empieza: la caja del negocio y la billetera de la casa son la misma. Separarlas es la única forma de saber si el negocio realmente te está dejando dinero."
      updated="28 de noviembre de 2026"
      readingMinutes={4}
    >
      <GuideSection title="¿Por qué mezclarlos es un problema?">
        <ul>
          <li>No sabes cuánto gana el negocio, porque parte de la ganancia se fue en cosas de la casa.</li>
          <li>La caja nunca cuadra: falta dinero y no sabes si es un error o un retiro que no anotaste.</li>
          <li>Te puede faltar para pagarle al proveedor justo cuando llega la factura.</li>
          <li>Si algún día pides un crédito o buscas un socio, no tienes cómo mostrar lo que el negocio genera.</li>
        </ul>
      </GuideSection>

      <GuideSection title="Paso 1: una cuenta para el negocio">
        <p>
          Lo ideal es tener una cuenta solo para el negocio, aunque sea una cuenta vista o una cuenta RUT distinta a la tuya.
          Ahí entran las ventas con tarjeta y transferencia, y desde ahí pagas a proveedores, arriendo y servicios.
        </p>
      </GuideSection>

      <GuideSection title="Paso 2: págate un sueldo">
        <p>
          En vez de sacar “cuando se necesita”, define un monto fijo que te pagas cada semana o cada mes. Así la casa tiene un
          ingreso que puedes planificar y el negocio sabe cuánto tiene que cubrir.
        </p>
        <p>Para que el sueldo no se coma el negocio, tiene que salir de la ganancia, no de las ventas:</p>
        <Formula>Ganancia del mes = Ventas − Costo de lo vendido − Gastos del negocio</Formula>
        <p>
          Si en un mes vendiste $3.000.000, la mercadería te costó $1.900.000 y los gastos fueron $450.000, la ganancia es
          $650.000. Un sueldo de $500.000 deja $150.000 en el negocio para imprevistos o para crecer.
        </p>
      </GuideSection>

      <GuideSection title="Paso 3: anota cada retiro">
        <p>
          A veces vas a sacar algo extra: un imprevisto, mercadería del local para la casa. No está mal, pero anótalo como{" "}
          <strong>retiro</strong>, nunca como gasto del negocio. Un retiro no es un costo: es parte de la ganancia que te llevas.
        </p>
        <Formula>Lo que queda en el negocio = Ganancia − Sueldo − Retiros</Formula>
        <p>Si esa cuenta da negativa varios meses seguidos, el negocio te está prestando dinero a ti y no al revés.</p>
      </GuideSection>

      <GuideSection title="Revisa una vez al mes">
        <ul>
          <li>¿Cuánto ganó el negocio?</li>
          <li>¿Cuánto te llevaste entre sueldo y retiros?</li>
          <li>¿Quedó algo para el mes siguiente?</li>
        </ul>
        <p>Con esas tres respuestas sabes si puedes subirte el sueldo, si tienes que ajustar precios o si conviene recortar gastos.</p>
      </GuideSection>

      <GuideSection title="Hazlo en tu celular">
        <p>
          En <SignupLink className="text-primary underline-offset-4 hover:underline">OrdenSimple</SignupLink> anotas tus ventas
          y gastos, y la ganancia del mes se calcula sola. Con el plan Pro, además, registras lo que sacas para ti como retiro,
          separado de los gastos, y ves cuánto te llevaste y cuánto quedó en el negocio.
        </p>
      </GuideSection>
    </GuidePage>
  )
}
