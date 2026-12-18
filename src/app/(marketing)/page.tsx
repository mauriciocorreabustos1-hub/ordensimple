import type { Metadata } from "next"
import Image, { getImageProps } from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { PriceTag } from "@/components/landing/price-tag"
import { FAQ_GROUPS } from "@/components/landing/content"
import { LegacyHashRedirect } from "@/components/landing/legacy-hash-redirect"
import { StructuredData } from "@/components/landing/structured-data"
import { BusinessFinder } from "@/components/landing/business-finder"
import { Testimonials } from "@/components/landing/testimonials"
import { TrustSection } from "@/components/landing/trust-section"
import { BusinessTypesLoop } from "@/components/landing/business-types-loop"
import { ProductShowcase } from "@/components/landing/product-showcase"
import { DesktopPreview } from "@/components/landing/desktop-preview"
import { MsStoreBadge } from "@/components/landing/ms-store-badge"
import { getUserCount } from "@/components/landing/user-count"
import { TurnTicket } from "@/components/landing/turn-ticket"
import { OrdenCrmBand } from "@/components/landing/ordencrm-band"
import {
  BeforeAfter,
  Container,
  FaqList,
  MoreLink,
  PricingCards,
  Section,
  SectionTitle,
  ReceiptSteps,
} from "@/components/landing/sections"
import { SignupLink } from "@/components/landing/signup-link"
import { PhoneFrame } from "@/components/landing/phone-frame"
import { cn } from "@/lib/utils"

export const metadata: Metadata = {
  title: { absolute: "Sistema de ventas e inventario para pymes · OrdenSimple" },
  description: "Punto de venta, caja, inventario y fiado para almacenes, restaurantes y pymes de Chile. Úsalo desde el celular o el computador. Empieza gratis.",
  alternates: { canonical: "/" },
}

// Se regenera cada 10 minutos para que el contador de cuentas esté al día (cuenta registros, no uso).
export const revalidate = 600

const TOP_FAQ = FAQ_GROUPS.flatMap((g) => g.items).slice(0, 4)

/** Adelanta la imagen principal de la portada, solo la que se ve en esa pantalla (celular o computador). */
function HeroPreload({ src, width, height, sizes, media }: { src: string; width: number; height: number; sizes: string; media: string }) {
  const { props } = getImageProps({ src, width, height, sizes, alt: "" })
  return <link rel="preload" as="image" href={props.src} imageSrcSet={props.srcSet} imageSizes={sizes} media={media} fetchPriority="high" />
}

/** Tres cifras que responden lo primero que se pregunta. Solo cosas que la app cumple. */
function HeroFacts({ className }: { className?: string }) {
  return (
    <dl data-hero-item className={cn("grid max-w-xl [--d:0.65s] grid-cols-3 divide-x border-y border-foreground/15", className)}>
      {[
        { label: "Cerrar la caja (Pro)", value: "1 min", note: "sin contar a mano" },
        { label: "Para empezar", value: "2 min", note: "sin instalar nada" },
        { label: "Tarjeta", value: "Ninguna", note: "el plan Gratis no vence" },
      ].map((s) => (
        <div key={s.label} className="flex flex-col py-3 pr-3 pl-3 first:pl-0">
          <dt className="text-xs text-muted-foreground">{s.label}</dt>
          <dd className="tabular font-display text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{s.value}</dd>
          <dd className="text-xs text-pretty text-muted-foreground">{s.note}</dd>
        </div>
      ))}
    </dl>
  )
}

export default async function LandingPage() {
  const users = await getUserCount()
  return (
    <>
      <HeroPreload src="/producto/movil-inicio.jpg" width={975} height={1130} sizes="304px" media="(max-width: 639.98px)" />
      <HeroPreload src="/producto/caja.jpg" width={1840} height={1400} sizes="(min-width: 1024px) 600px, 100vw" media="(min-width: 640px)" />
      <StructuredData />
      <LegacyHashRedirect />

      <section data-hero className="ruled-page overflow-x-clip">
        <Container className="grid items-center gap-y-[var(--line)] pt-[var(--line)] pb-[calc(var(--line)*2)] sm:gap-y-[calc(var(--line)*2)] sm:pt-[calc(var(--line)*3)] sm:pb-[calc(var(--line)*3)] lg:grid-cols-12 lg:gap-x-10">
          <div data-hero-copy className="space-y-[var(--line)] pl-5 sm:pl-8 lg:col-span-6">
            <h1 data-hero-title className="font-display text-[2.5rem] leading-[48px] font-semibold tracking-tight max-sm:text-balance sm:text-[3.6rem] sm:leading-[72px] lg:text-[clamp(3rem,4vw,3.85rem)] lg:leading-[64px]">
              {/* Cada frase sube desde una ranura (la entrada es CSS: no espera a que cargue nada). */}
              <span className="hero-slot">
                <span className="hero-line">Deja el cuaderno.</span>
              </span>{" "}
              <span className="hero-slot">
                <span className="hero-line [--d:0.12s]">Ten todo tu negocio bajo control.</span>
              </span>
            </h1>
            <p data-hero-lead className="max-w-xl [--d:0.45s] text-pretty text-foreground/80 leading-[var(--line)] lg:text-lg">
              Ventas, caja, inventario, fiado y clientes en un solo lugar<span className="max-sm:hidden">, para almacenes, restaurantes y pymes de Chile</span>. Desde el
              celular o el computador, sin instalar nada.
            </p>
            <div data-hero-item className="flex gap-2 [--d:0.55s] sm:gap-3">
              <Button data-magnetic size="lg" className="h-12 px-6 text-base max-sm:flex-1 max-sm:px-3" asChild>
                <SignupLink loggedInLabel="Ir a mi negocio">Comenzar gratis</SignupLink>
              </Button>
              <Button data-magnetic size="lg" variant="outline" className="h-12 bg-card px-6 text-base max-sm:px-4" asChild>
                <Link href="/demo">
                  <span className="sm:hidden">Ver demo</span>
                  <span className="max-sm:hidden">Ver demostración</span>
                </Link>
              </Button>
            </div>
            <HeroFacts className="max-sm:hidden" />
          </div>

          {/* El producto real como protagonista: la pantalla del cierre de caja, con la boleta (la marca) encima. */}
          {/* En el celular se ve la app como se ve en el celular: la pantalla de Inicio, con la etiqueta colgando. */}
          <div data-hero-phone className="relative -mb-[calc(var(--line)*2)] sm:hidden">
            <PhoneFrame
              cut
              fetchPriority="high"
              src="/producto/movil-inicio.jpg"
              width={975}
              height={1130}
              alt="Inicio de OrdenSimple en el celular: cuánto te quedó hoy, lo que vendiste y lo que gastaste"
              className="max-w-[19rem]"
            />
            <div className="absolute -top-5 right-0 z-10 rotate-[-4deg]">
              <PriceTag hole="bg-card">
                <span className="font-display text-2xl font-semibold">$0</span>
                <span className="text-sm font-medium">para empezar</span>
              </PriceTag>
            </div>
          </div>

          <div className="relative pt-8 pb-10 max-sm:hidden lg:col-span-6 lg:pb-16">
            <figure className="overflow-hidden rounded-xl border bg-card shadow-[0_40px_80px_-40px_rgb(0_0_0/0.35)]">
              <div className="flex items-center gap-1.5 border-b bg-muted/50 px-3 py-2" aria-hidden>
                <span className="size-2.5 rounded-full bg-foreground/15" />
                <span className="size-2.5 rounded-full bg-foreground/15" />
                <span className="size-2.5 rounded-full bg-foreground/15" />
                <span className="ml-2 truncate font-mono text-[11px] text-muted-foreground">ordensimple.cl · Cierre de caja</span>
              </div>
              <Image
                src="/producto/caja.jpg"
                width={1840}
                height={1400}
                // Sin "priority": la del computador y la del celular se descargan solo donde se ven.
                fetchPriority="high"
                sizes="(min-width: 1024px) 600px, 100vw"
                alt="Pantalla real del cierre de caja de OrdenSimple: ventas del día, cómo te pagaron y el efectivo por cuadrar"
                className="h-auto w-full"
              />
              <figcaption className="sr-only">Cierre de caja en OrdenSimple, con los datos de ejemplo de un almacén.</figcaption>
            </figure>
            {/* El mismo negocio en el celular: la pantalla real de Registrar venta. */}
            <div className="absolute -bottom-4 -left-3 hidden w-[9.5rem] rounded-[1.6rem] border-[5px] border-foreground/85 bg-foreground/85 shadow-[0_30px_60px_-25px_rgb(0_0_0/0.5)] sm:block lg:-left-8 lg:w-[10.5rem]">
              <Image
                src="/producto/venta.jpg"
                width={1024}
                height={1370}
                sizes="170px"
                alt="Registrar venta en el celular con OrdenSimple: forma de pago y vuelto calculado"
                className="h-auto w-full rounded-[1.25rem]"
              />
            </div>
            <div data-hero-tag className="absolute -top-6 right-2 z-30 origin-right sm:-top-2 sm:right-6">
              <PriceTag hole="bg-card">
                <span className="font-display text-3xl font-semibold">$0</span>
                <span className="text-sm font-medium">para empezar</span>
              </PriceTag>
            </div>
          </div>

          {/* Cuántos somos, como número de atención: se actualiza solo cada 10 minutos (ver revalidate arriba). */}
          {users ? (
            <div data-hero-item className="[--d:0.75s] max-sm:hidden sm:pl-8 lg:col-span-12">
              <TurnTicket users={users} />
            </div>
          ) : null}
        </Container>
      </section>

      {/* En el celular, las cifras y el número de atención van después de la pantalla. */}
      <div className="space-y-6 border-b bg-card px-4 py-6 sm:hidden">
        <HeroFacts />
        {users ? <TurnTicket users={users} /> : null}
      </div>

      <BusinessTypesLoop />

      <ProductShowcase />

      {/* OrdenSimple para PC: todo el negocio en el computador, con impresión directa. */}
      <Section className="overflow-hidden border-t-0 bg-accent/50">
        <div className="grid items-center gap-10 sm:gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[3.25rem] sm:leading-[1.04]">
                Tu caja en el computador: vende, imprime y atiende al siguiente
              </h2>
              <p className="text-pretty text-muted-foreground sm:text-lg">
                Instala OrdenSimple gratis desde Microsoft Store. Registras la venta y el comprobante sale impreso en el mismo segundo, en tu impresora de siempre.
              </p>
            </div>
            <dl data-stagger className="grid gap-x-8 gap-y-4 max-sm:hidden sm:grid-cols-2">
              {[
                { title: "Imprime al instante", text: "Un clic y el comprobante, la cuenta o la comanda sale impresa, sin ventanas ni configuraciones." },
                { title: "Cocina sin gritos", text: "La comanda llega impresa a la cocina con letra grande, y suena un aviso en el celular." },
                { title: "Todo tu negocio", text: "Ventas, caja, inventario, fiado, reportes y comandas en una sola ventana." },
                { title: "Segura y siempre al día", text: "Verificada por Microsoft y con actualizaciones automáticas. Usa tu misma cuenta." },
              ].map((f) => (
                <div key={f.title} className="border-t border-foreground/15 pt-3">
                  <dt className="font-semibold">{f.title}</dt>
                  <dd className="mt-0.5 text-sm text-pretty text-muted-foreground">{f.text}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center gap-3">
              <MsStoreBadge />
              <Button size="lg" variant="outline" className="h-[52px]" asChild>
                <Link href="/descargar">Ver cómo funciona</Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">Gratis para Windows 10 y 11. Funciona con impresoras térmicas, USB y de red.</p>
          </div>
          <div data-tilt>
            <DesktopPreview />
          </div>
        </div>
      </Section>

      <Section>
        <SectionTitle
          animated
          align="left"
          title="Lo que cambia cuando dejas el cuaderno"
          description="Las mismas cosas que ya haces en tu negocio, pero sin que se te pierda nada."
        />
        <div className="mt-7 sm:mt-10">
          <BeforeAfter />
        </div>
        <MoreLink href="/funciones">Ver todas las funciones</MoreLink>
      </Section>

      <BusinessFinder />

      <OrdenCrmBand />

      <Testimonials />

      <TrustSection users={users} />

      <Section muted>
        <SectionTitle animated eyebrow="Precios" title="Empieza gratis. Crece cuando lo necesites." />
        <div className="mt-7 sm:mt-12">
          <PricingCards compact />
        </div>
        <MoreLink href="/precios">Comparar planes</MoreLink>
      </Section>

      <Section>
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-12">
          <div className="space-y-4">
            <SectionTitle
              align="left"
              title="¿Tienes dudas?"
              description="Lo que más nos preguntan los dueños de negocio antes de empezar."
            />
            <Link href="/preguntas-frecuentes" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
              Ver todas las preguntas
            </Link>
          </div>
          <FaqList items={TOP_FAQ} />
        </div>
      </Section>

      {/* El cierre: la invitación y lo poco que hay que hacer para empezar. */}
      <section className="overflow-x-clip bg-deep text-deep-foreground">
        <Container className="grid items-center gap-10 py-12 sm:gap-12 sm:py-16 md:grid-cols-2 md:gap-16 md:py-24">
          <div className="space-y-4">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-[3.25rem] sm:leading-[1.04]">
              Hoy mismo puedes cerrar el cuaderno.
            </h2>
            <p className="text-lg text-pretty text-deep-foreground/75">Empieza en 2 minutos, sin instalar nada y sin tarjeta.</p>
            {users && users > 1 ? (
              <p className="text-deep-foreground/90">
                Únete a las <span className="tabular font-semibold">{users.toLocaleString("es-CL")}</span> personas que ya están en OrdenSimple.
              </p>
            ) : null}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <Button data-magnetic size="lg" className="h-12 bg-deep-foreground px-6 text-base text-deep hover:bg-deep-foreground/90" asChild>
                <SignupLink loggedInLabel="Ir a mi negocio">Crear mi cuenta gratis</SignupLink>
              </Button>
              <Button size="lg" variant="outline" className="h-12 border-deep-foreground/40 bg-transparent px-6 text-base text-deep-foreground hover:bg-deep-foreground/10 hover:text-deep-foreground dark:bg-transparent" asChild>
                <Link href="/como-funciona">Conoce cómo funciona</Link>
              </Button>
            </div>
          </div>
          <ReceiptSteps />
        </Container>
      </section>
    </>
  )
}
