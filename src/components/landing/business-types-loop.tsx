import Link from "next/link"

// Para quién es OrdenSimple: una franja quieta, cada rubro enlazado a su página (antes era una cinta en movimiento).
const TYPES = [
  { href: "/rubros/almacenes", label: "Almacenes" },
  { href: "/restaurantes", label: "Restaurantes y cafés" },
  { href: "/rubros/peluquerias", label: "Peluquerías" },
  { href: "/rubros/ferreterias", label: "Ferreterías y talleres" },
  { href: "/rubros/vender-por-whatsapp", label: "Ventas por WhatsApp" },
  { href: "/rubros/emprendimientos", label: "Emprendimientos" },
]

export function BusinessTypesLoop() {
  return (
    <nav aria-label="OrdenSimple por tipo de negocio" className="bg-deep text-deep-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:gap-8">
        <p className="shrink-0 text-sm text-deep-foreground/70">Hecho para</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2 lg:gap-x-1">
          {TYPES.map((t, i) => (
            <li key={t.href} className="flex items-center">
              {i > 0 ? (
                <span aria-hidden className="mx-2 hidden text-deep-foreground/35 lg:inline">
                  /
                </span>
              ) : null}
              <Link href={t.href} className="text-[15px] font-medium whitespace-nowrap underline-offset-4 hover:underline">
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
