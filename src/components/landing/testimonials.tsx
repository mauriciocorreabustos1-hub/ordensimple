import Image from "next/image"
import { Container } from "@/components/landing/sections"

/**
 * "Negocios que crecen con OrdenSimple": testimonios de clientes reales, publicados con su permiso.
 * Para agregar uno, súmalo a TESTIMONIALS (la foto o el logo va en /public/testimonios). Mientras la lista esté vacía,
 * la sección no aparece: nunca se muestran testimonios de ejemplo como si fueran clientes.
 * Con uno solo se muestra destacado junto al comprobante por WhatsApp; con más, en columnas.
 */
type Testimonial = {
  business: string
  /** Rubro del negocio, solo si lo sabemos. */
  kind?: string
  quote: string
  /** Nombre de quien habla, solo si autorizó publicarlo. */
  person?: string
  /** Ruta en /public, por ejemplo "/testimonios/almacen-rosita.jpg". */
  image?: string
  /** Funciones de OrdenSimple que usa, en palabras simples. */
  uses: string[]
}

const TESTIMONIALS: Testimonial[] = [
  {
    business: "NATPLEN Natural Plenitud",
    person: "Jimena Rojas Colvin",
    quote:
      "OrdenSimple me ha ayudado a mantener el inventario actualizado. Además, como atiendo la mayoría de los pedidos por WhatsApp, puedo enviar un comprobante de venta para recordar los productos, precio y monto a transferir, antes del pago y boleta definitiva. Agradecida del sistema.",
    uses: ["inventario", "comprobante de venta por WhatsApp"],
  },
]

function Signature({ t }: { t: Testimonial }) {
  return (
    <div className="flex items-center gap-3">
      {t.image ? <Image src={t.image} alt={`Logo de ${t.business}`} width={48} height={48} className="size-12 rounded-full object-cover" /> : null}
      <div className="min-w-0 text-sm">
        {t.person ? <p className="font-semibold">{t.person}</p> : null}
        <p className={t.person ? "text-muted-foreground" : "font-semibold"}>
          {t.business}
          {t.kind ? `, ${t.kind}` : ""}
        </p>
      </div>
    </div>
  )
}

/** Cómo se ve el comprobante que OrdenSimple arma para WhatsApp (mismo formato que saleReceiptText). */
function WhatsAppReceipt() {
  return (
    <figure className="mx-auto w-full max-w-sm" aria-label="Ejemplo de comprobante de venta enviado por WhatsApp">
      <div className="rounded-2xl bg-[#e7ded3] p-4 shadow-sm ring-1 ring-black/5">
        <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3.5 py-3 font-mono text-[12.5px] leading-relaxed text-[#13201c] shadow-[0_1px_0_rgba(0,0,0,0.08)]">
          <p className="font-semibold">Tu negocio</p>
          <p>Comprobante de venta N° 0142</p>
          <p className="text-[#13201c]/60">hoy, 18:40</p>
          <p className="mt-2">2 × Jabón de avena: $7.000</p>
          <p>1 × Aceite de almendras: $8.500</p>
          <p className="mt-2 font-semibold">Total: $15.500 (Transferencia)</p>
          <p className="mt-2 text-[#13201c]/60">No válido como boleta. ¡Gracias por tu compra!</p>
          <p className="mt-1 text-right text-[10px] text-[#13201c]/50">18:41 ✓✓</p>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">
        Ejemplo del comprobante que se envía desde OrdenSimple
      </figcaption>
    </figure>
  )
}

export function Testimonials() {
  if (!TESTIMONIALS.length) return null
  const [first] = TESTIMONIALS
  return (
    <section aria-labelledby="testimonios-titulo" className="border-t bg-muted/30">
      <Container className="py-12 sm:py-16 md:py-24">
        <h2 id="testimonios-titulo" className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[3.25rem] sm:leading-[1.04]">
          Negocios que crecen con OrdenSimple
        </h2>
        {TESTIMONIALS.length === 1 ? (
          <div className="mt-7 grid grid-cols-[minmax(0,1fr)] items-center gap-8 sm:mt-10 sm:gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <figure className="border-l-2 border-primary/50 pl-5 sm:pl-8">
              <blockquote className="font-display text-lg leading-snug text-pretty sm:text-2xl">“{first.quote}”</blockquote>
              <figcaption className="mt-6">
                <Signature t={first} />
                <p className="mt-3 text-xs text-muted-foreground">Usa: {first.uses.join(", ")}</p>
              </figcaption>
            </figure>
            <WhatsAppReceipt />
          </div>
        ) : (
          <ul data-stagger className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <li key={t.business} className="flex flex-col rounded-2xl border bg-card p-6">
                <blockquote className="flex-1 text-pretty">“{t.quote}”</blockquote>
                <div className="mt-5 border-t pt-4">
                  <Signature t={t} />
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Usa: {t.uses.join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  )
}
