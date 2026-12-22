import { getAppUrl } from "@/lib/app-url"
import { BILLING_ENABLED, PLANS } from "@/lib/plans"
import { RUBROS } from "@/lib/rubros"

// Resumen de OrdenSimple para buscadores y asistentes con IA (formato llms.txt): qué es, para quién, cuánto cuesta
// y sus páginas principales. Google no lo usa para posicionar; ChatGPT, Perplexity y otros sí pueden leerlo.
const NL = String.fromCharCode(10)

export const dynamic = "force-static"
export const revalidate = 86400

export function GET() {
  const u = getAppUrl()
  const price = BILLING_ENABLED
    ? `El plan Gratis no vence y no pide tarjeta. El plan Pro cuesta ${PLANS.PRO.priceLabel} al mes y el plan Empresa ${PLANS.BUSINESS.priceLabel} al mes (pesos chilenos), sin permanencia.`
    : "El plan Gratis no vence y no pide tarjeta. Durante el lanzamiento, las funciones Pro también son gratis."
  const body = `# OrdenSimple

> OrdenSimple es un software de gestión en español para emprendedores y pymes de Chile: almacenes, minimarkets, carnicerías, restaurantes, cafés, peluquerías, ferreterías y negocios de servicios. Se usa desde el celular, el computador o la app para Windows.

Permite anotar ventas y gastos, llevar el fiado, hacer el cierre de caja, controlar inventario con código de barras (por unidad, kilo, litro o metro), armar combos y variantes, dividir un pago entre varios medios, cobrar precio por mayor, repetir los gastos fijos cada mes, anotar vencimientos por lote, calcular recetas que llevan otras recetas, ponerle presupuesto a cada tipo de gasto, hacer pedidos a proveedores, calcular merma y rendimiento, tener una tienda online con su propia marca, agregados por producto, despacho por zonas y pedidos por WhatsApp, agenda y reservas, comandas para cocina, cotizaciones, cobros con Mercado Pago, promociones y cupones, tarjetas de fidelidad, una página de enlaces (OrdenSimple Links) y reportes con IVA.

${price}

No emite boletas ni facturas electrónicas y no se conecta con el SII.

Es un producto de Orfex Group (https://www.orfex.cl). Contacto: contacto@ordensimple.cl.

## Producto

- [Funciones](${u}/funciones): todo lo que hace, explicado en palabras simples.
- [Precios](${u}/precios): planes Gratis, Pro y Empresa.
- [Cómo funciona](${u}/como-funciona): un día de trabajo con OrdenSimple.
- [Restaurantes](${u}/restaurantes): comandas, mesas y cocina.
${RUBROS.map((r) => `- [${r.name}](${u}/rubros/${r.slug}): ${r.metaDescription}`).join(NL)}
- [Demostración](${u}/demo): recorrido sin crear cuenta.
- [Software de gestión para pymes en Chile](${u}/software-de-gestion-para-pymes): qué resuelve, qué no hace y cuánto cuesta.
- [OrdenSimple vs. Excel y cuaderno](${u}/ordensimple-vs-excel): comparación honesta y cuándo conviene cada uno.
- [Preguntas frecuentes](${u}/preguntas-frecuentes)

## Guías y calculadoras gratis

- [Cómo ordenar mi negocio en 7 días](${u}/guias/como-ordenar-mi-negocio): plan paso a paso para un negocio pequeño.
- [Guías para tu negocio](${u}/guias): fiado, cierre de caja, ganancia, inventario y más.
- [Calculadoras](${u}/calculadoras): precio de venta, punto de equilibrio, meta de ganancia, IVA (19 %) y comisión de la máquina de tarjetas.

## Integraciones

- [Integración con OrdenCRM](${u}/ordencrm): clientes, ventas y cotizaciones pasan solos a OrdenCRM (ordencrm.cl), el CRM del mismo equipo.

## Para desarrolladores

- [API de OrdenSimple](${u}/desarrolladores): lectura de clientes, ventas, cotizaciones y productos, con avisos (webhooks).

## Legal

- [Términos y condiciones](${u}/terminos)
- [Política de privacidad](${u}/privacidad)
`
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } })
}
