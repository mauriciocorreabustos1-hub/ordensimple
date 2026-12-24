import type { Metadata } from "next"
import { Breadcrumbs, JsonLd } from "@/components/landing/json-ld"
import { getAppUrl } from "@/lib/app-url"
import { PLANS } from "@/lib/plans"
import { FAQ_GROUPS } from "@/components/landing/content"
import {
  CtaSection,
  FaqList,
  PageHero,
  PricingCards,
  PricingComparison,
  Section,
  SectionTitle,
} from "@/components/landing/sections"

import { BILLING_ENABLED } from "@/lib/plans"

export const metadata: Metadata = {
  title: "Precios: plan gratis y Pro para pymes",
  description: BILLING_ENABLED
    ? "Empieza gratis con ventas, gastos, inventario y fiado. Pro desde $6.990 al mes suma cierre de caja, proveedores, IVA y más equipo. Cancelas cuando quieras."
    : "Empieza gratis. Durante el lanzamiento, las funciones Pro (proveedores, reportes y equipo) también son gratis.",
  alternates: { canonical: "/precios" },
}

const PRICING_FAQ = FAQ_GROUPS.find((g) => g.title === "Cuenta y precios")?.items ?? []

export default function PricingPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "Precios", path: "/precios" }]} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          "@id": `${getAppUrl()}/#software`,
          name: "OrdenSimple",
          url: getAppUrl(),
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web, Windows 10, Windows 11",
          inLanguage: "es-CL",
          offers: (["FREE", "PRO", "BUSINESS"] as const)
            .map((k) => ({ plan: PLANS[k], price: k === "FREE" ? 0 : Number(PLANS[k].priceLabel.replace(/\D/g, "")) }))
            .filter((o) => o.price > 0 || o.plan.priceLabel === "$0")
            .map((o) => ({ "@type": "Offer", name: `Plan ${o.plan.name}`, price: String(o.price), priceCurrency: "CLP", url: `${getAppUrl()}/precios` })),
        }}
      />
      <PageHero
        eyebrow="Precios"
        title="Empieza gratis. Crece cuando lo necesites."
        description={
          BILLING_ENABLED
            ? "El plan Gratis no vence y no pide tarjeta. Cuando necesites más, Pro o Empresa se pagan mes a mes con Mercado Pago y los cancelas cuando quieras."
            : "El plan Gratis no vence y no pide tarjeta. Durante el lanzamiento, además, puedes usar todo lo de Pro sin pagar."
        }
      />

      <Section muted className="border-t-0">
        <h2 className="sr-only">Planes y precios</h2>
        <PricingCards compact fineprint={false} mlNote />
        {/* Cómo se cobra, a la vista (antes en letra chica). Solo condiciones que ya existen. */}
        <dl className="mt-10 grid gap-x-8 gap-y-5 border-t border-foreground/15 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {(BILLING_ENABLED
            ? [
                ["Mes a mes", "Pro y Empresa se pagan cada mes con Mercado Pago, con tarjeta de crédito o débito."],
                ["Cancelas cuando quieras", "Sin permanencia: el plan sigue hasta el final de lo que ya pagaste."],
                ["Tus datos se quedan", "Si vuelves al plan Gratis, tus ventas y productos no se borran."],
                ["Cobros online: 1 %", "Si cobras con Mercado Pago, OrdenSimple cobra 1 % por pago, aparte de la comisión de Mercado Pago."],
              ]
            : [
                ["Gratis para empezar", "El plan Gratis no vence y no pide tarjeta."],
                ["Pro sin costo por ahora", "Durante el lanzamiento usas lo de Pro sin pagar. Te avisaremos 5 días antes de empezar a cobrar."],
                ["Tus datos se quedan", "Si vuelves al plan Gratis, tus ventas y productos no se borran."],
                ["Cobros online: 1 %", "Si cobras con Mercado Pago, OrdenSimple cobra 1 % por pago, aparte de la comisión de Mercado Pago."],
              ]
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="font-semibold">{k}</dt>
              <dd className="mt-1 text-sm text-pretty text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <SectionTitle eyebrow="Comparación" title="¿Qué incluye cada plan?" />
        <div className="mt-12">
          <PricingComparison />
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {BILLING_ENABLED
              ? "Precios mensuales en pesos chilenos. Pro y Empresa se pagan con Mercado Pago (tarjeta de crédito o débito), se renuevan solos cada mes y los cancelas cuando quieras."
              : "Durante el lanzamiento todavía no se realizan cobros."}
          </p>
        </div>
      </Section>

      <Section muted>
        <div className="grid gap-10 md:grid-cols-[1fr_1.5fr] md:gap-16">
          <SectionTitle title="Sobre precios y tu cuenta" />
          <FaqList items={PRICING_FAQ} />
        </div>
      </Section>

      <CtaSection title="Empieza hoy, sin costo" text="Crea tu cuenta gratis en menos de un minuto." />
    </>
  )
}
