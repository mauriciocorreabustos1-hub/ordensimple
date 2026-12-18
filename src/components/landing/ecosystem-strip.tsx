import Link from "next/link"
import { ArrowUpRight, Truck } from "lucide-react"
import { LogoMark } from "@/components/app/logo"

// Productos del mismo equipo, como un archivador con tres pestañas: OrdenSimple (aquí), OrdenCRM y FreightGo.
// Solo productos que ya están funcionando: nada "próximamente".
const UTM = "utm_source=ordensimple&utm_medium=referral&utm_campaign=ecosistema"

export function EcosystemStrip() {
  return (
    <section aria-labelledby="ecosistema-titulo" className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:pt-14 sm:pb-10 sm:px-6">
      <h2 id="ecosistema-titulo" className="mb-4 text-sm font-medium text-deep-foreground/70">
        Productos de nuestro equipo
      </h2>
      <ul className="grid overflow-hidden rounded-2xl border border-deep-foreground/15 md:grid-cols-3">
        <li className="flex items-start gap-3 border-deep-foreground/15 bg-deep-foreground/[0.06] p-4 sm:p-5 max-md:border-b md:border-r">
          <LogoMark className="mt-0.5 size-8 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              OrdenSimple
              <span className="rounded-full border border-deep-foreground/25 px-2 py-0.5 text-[11px] font-normal text-deep-foreground/75">Estás aquí</span>
            </p>
            <p className="text-sm text-deep-foreground/70">Ventas, caja, inventario y clientes del día a día.</p>
          </div>
        </li>
        <li className="border-deep-foreground/15 max-md:border-b md:border-r">
          <Link href="/ordencrm" className="group flex h-full items-start gap-3 p-4 sm:p-5 transition-colors hover:bg-deep-foreground/[0.06]">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG pequeño y fijo */}
              <img loading="lazy" src="/brand/ordencrm/ordencrm-isotipo.svg" alt="" width={22} height={22} className="size-5" />
            </span>
            <span className="min-w-0 space-y-1">
              <span className="block font-semibold group-hover:underline">OrdenCRM</span>
              <span className="block text-sm text-deep-foreground/70">Seguimiento de clientes y negocios. Se conecta con OrdenSimple.</span>
            </span>
          </Link>
        </li>
        <li>
          <a href={`https://www.freightgo.cl/?${UTM}`} target="_blank" rel="noopener" className="group flex h-full items-start gap-3 p-4 sm:p-5 transition-colors hover:bg-deep-foreground/[0.06]">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#0870e8] text-white">
              <Truck className="size-4.5" aria-hidden />
            </span>
            <span className="min-w-0 space-y-1">
              <span className="flex items-center gap-1 font-semibold group-hover:underline">
                FreightGo
                <ArrowUpRight className="size-3.5 opacity-70" aria-hidden />
              </span>
              <span className="block text-sm text-deep-foreground/70">Compara fletes con transportistas de Chile. Para empresas con RUT.</span>
            </span>
          </a>
        </li>
      </ul>
    </section>
  )
}
