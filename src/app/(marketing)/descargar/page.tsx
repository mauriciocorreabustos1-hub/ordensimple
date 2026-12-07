import type { Metadata } from "next"
import { Breadcrumbs } from "@/components/landing/json-ld"
import Link from "next/link"
import { Monitor, Printer, RefreshCw, Wifi } from "lucide-react"
import { CtaSection, PageHero, Section } from "@/components/landing/sections"
import { DESKTOP_DOWNLOAD_URL } from "@/lib/desktop"
import { MsStoreBadge } from "@/components/landing/ms-store-badge"

export const metadata: Metadata = {
  title: "OrdenSimple para PC",
  description: "Descarga OrdenSimple para Windows: tu negocio en su propia ventana, con comprobantes y comandas que salen directo en tus impresoras, sin la ventana de impresión.",
  alternates: { canonical: "/descargar" },
}

const FEATURES = [
  { icon: Printer, title: "Imprime al instante", text: "Un clic y el comprobante, la cuenta o la comanda sale en la impresora que elijas. Sin ventanas ni configuraciones." },
  { icon: Wifi, title: "Impresoras USB y de red", text: "Cualquier impresora instalada en Windows y las de cocina conectadas por Wi-Fi o cable, por su dirección IP." },
  { icon: Monitor, title: "Su propia ventana", text: "Un ícono en el escritorio que abre tu negocio al tiro, separado del navegador." },
  { icon: RefreshCw, title: "Segura y siempre al día", text: "Verificada por Microsoft y se actualiza sola desde la tienda. Todo lo nuevo aparece sin reinstalar nada." },
]

const REQUIREMENTS = [
  { label: "Sistema", value: "Windows 10 u 11 de 64 bits" },
  { label: "Instalación", value: "Desde Microsoft Store o con el instalador directo" },
  { label: "Cuenta", value: "La misma de OrdenSimple, que puede ser la gratuita" },
  { label: "Internet", value: "Para entrar a tu cuenta y mantener tus datos al día" },
  { label: "Precio", value: "Gratis" },
]

export default function DownloadPage() {
  return (
    <>
      <Breadcrumbs items={[{ name: "OrdenSimple para PC", path: "/descargar" }]} />
      <PageHero
        title="Cobra, imprime y atiende al siguiente"
        description="OrdenSimple para el computador de tu caja: el comprobante sale impreso en el mismo segundo en que registras la venta, y la comanda llega impresa a la cocina."
      />
      <Section className="border-t-0">
        <div className="mx-auto max-w-4xl space-y-10 px-4 py-12">
          <div className="flex flex-col items-start gap-3">
            <MsStoreBadge height={56} />
            <p className="text-sm text-muted-foreground">Gratis para Windows 10 y 11, verificada por Microsoft. Usa tu misma cuenta de OrdenSimple.</p>
          </div>

          {/* Lo que hace la app, junto al comprobante que sale impreso (datos de ejemplo). */}
          <div className="grid items-start gap-10 sm:grid-cols-[minmax(0,1fr)_13rem]">
            <ul className="grid gap-x-8 sm:grid-cols-1 md:grid-cols-2">
              {FEATURES.map((f) => (
                <li key={f.title} className="space-y-1.5 border-t py-4">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <f.icon className="size-4 text-primary" aria-hidden />
                    {f.title}
                  </h2>
                  <p className="text-sm text-pretty text-muted-foreground">{f.text}</p>
                </li>
              ))}
            </ul>
            <div aria-hidden className="mx-auto w-52 rotate-1 max-sm:hidden">
              <div className="h-2 rounded-t-sm bg-foreground/80" />
              <div className="receipt-edge mx-2 bg-[#fbfaf6] px-4 pt-3 pb-8 font-mono text-[11px] leading-5 text-[#13201c] drop-shadow-[0_14px_22px_rgb(0_40_30/0.14)]">
                <p className="text-center font-semibold">Almacén Don Pedro</p>
                <p className="text-center text-[#13201c]/60">Comprobante de venta</p>
                <div className="my-2 border-t border-dashed border-[#13201c]/30" />
                <p className="flex justify-between"><span>2 × Pan amasado</span><span>$4.800</span></p>
                <p className="flex justify-between"><span>1 × Café 250 g</span><span>$5.990</span></p>
                <div className="my-2 border-t border-dashed border-[#13201c]/30" />
                <p className="flex justify-between font-semibold"><span>Total</span><span>$10.790</span></p>
                <p className="flex justify-between text-[#13201c]/60"><span>Débito</span><span>$10.790</span></p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Lo que necesita tu computador</h2>
            <dl className="border-t border-foreground/80">
              {REQUIREMENTS.map((r) => (
                <div key={r.label} className="grid gap-1 border-b py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm font-semibold">{r.label}</dt>
                  <dd className="text-sm text-pretty text-muted-foreground">{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Cómo instalarla</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>
                Toca <strong>Descargar desde Microsoft Store</strong>. Se abre la tienda de tu computador: toca <strong>Obtener</strong>.
              </li>
              <li>Se instala sola en un minuto. Abre OrdenSimple desde el menú Inicio e inicia sesión con tu cuenta.</li>
              <li>
                En Configuración, sección Impresoras, elige <strong>Impresora de este PC</strong> y tu impresora. Toca <strong>Imprimir prueba</strong>.
              </li>
            </ol>
          </div>

          <p className="text-sm text-muted-foreground">
            ¿Tu computador no tiene Microsoft Store (por ejemplo, uno de empresa)?{" "}
            <a href={DESKTOP_DOWNLOAD_URL} className="text-primary underline-offset-2 hover:underline">
              Descarga el instalador directo
            </a>
            . Si Windows muestra “Windows protegió su PC”, toca “Más información” y luego “Ejecutar de todas formas”.
          </p>

          <p className="text-sm text-muted-foreground">
            ¿Usas celular o tablet? <Link href="/instalar" className="text-primary underline-offset-2 hover:underline">Instálala en tu celular</Link>.
          </p>
        </div>
      </Section>
      <CtaSection title="¿Todavía no tienes cuenta?" text="Créala gratis y después descarga la app para tu PC." />
    </>
  )
}
