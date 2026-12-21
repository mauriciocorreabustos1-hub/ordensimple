import { STAT_GROUP, StatCard } from "@/components/app/stat-card"
import { formatMoney } from "@/lib/currency"
import { SOURCE_LABEL } from "@/lib/links"
import { cn } from "@/lib/utils"
import type { StoreStats } from "@/server/queries/store-stats"

const number = (n: number) => n.toLocaleString("es-CL")

/** Resultados de la tienda en los últimos 30 días, con visitas anónimas y pedidos reales. */
export function StoreResults({ stats: s, currency }: { stats: StoreStats; currency: string }) {
  if (!s.visits && !s.orders && !s.bookings) {
    return <p className="max-w-prose text-muted-foreground">Todavía no hay visitas. Comparte el enlace de tu tienda en WhatsApp, Instagram o con el código QR, y aquí ves cuánta gente entra y cuánta compra.</p>
  }
  const steps = [
    { label: "Entraron a la tienda", value: s.visits },
    { label: "Miraron un producto", value: s.product },
    { label: "Agregaron algo al pedido", value: s.cart },
    { label: "Abrieron el pedido para enviarlo", value: s.checkout },
  ]
  return (
    <div className="space-y-8">
      <div className={cn("grid sm:grid-cols-2 xl:grid-cols-4", STAT_GROUP)}>
        <StatCard label="Visitas" value={number(s.visits)} hint="Personas distintas por día" />
        <StatCard label="Pedidos" value={number(s.orders)} hint={`${formatMoney(s.sold, currency)} en total`} />
        <StatCard label="Reservas en línea" value={number(s.bookings)} hint="Sin contar las canceladas" />
        <StatCard label="De cada 100 visitas, compran o reservan" value={s.conversion === null ? "Sin datos" : s.conversion.toLocaleString("es-CL")} hint={s.conversion === null ? "Se calcula desde 20 visitas" : `${number(s.orders + s.bookings)} de ${number(s.visits)}`} />
      </div>
      <div className="grid gap-8 lg:grid-cols-3">
        <List title="Hasta dónde llegan" rows={steps} />
        <List title="De dónde llegan" rows={s.sources.map((x) => ({ label: SOURCE_LABEL[x.source] ?? "Otros sitios", value: x.count }))} />
        <List title="Lo que más miran" rows={s.viewed.map((x) => ({ label: x.name, value: x.count }))} />
      </div>
      <p className="text-sm text-muted-foreground">Últimos {s.days} días. Las visitas se cuentan sin cookies y sin guardar datos de las personas.</p>
    </div>
  )
}

function List({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? (
        <ul className="mt-3 space-y-3">
          {rows.map((r, i) => (
            <li key={r.label + i} className="text-sm">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{r.label}</span>
                <span className="tabular font-medium">{number(r.value)}</span>
              </span>
              <span aria-hidden className="mt-1 block h-1.5 bg-muted">
                <span className="block h-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Sin datos todavía.</p>
      )}
    </section>
  )
}
