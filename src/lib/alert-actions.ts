/** Qué se puede hacer con un aviso, según la pantalla a la que lleva. */
const ACTIONS: [prefix: string, label: string][] = [
  ["/dashboard/proveedores", "Ver pagos"],
  ["/dashboard/inventario", "Revisar stock"],
  ["/dashboard/clientes", "Cobrar"],
  ["/dashboard/pedidos", "Atender pedido"],
  ["/dashboard/agenda", "Ver agenda"],
  ["/dashboard/gastos", "Confirmar gasto"],
  ["/dashboard/cotizaciones", "Ver cotización"],
  ["/dashboard/balance", "Anotar la cuota"],
  ["/dashboard/resultados", "Ver impuesto"],
  ["/dashboard/reportes", "Ver el día"],
  ["/dashboard/cobros", "Ver el cobro"],
]

export const alertAction = (url: string | null) => ACTIONS.find(([prefix]) => url?.startsWith(prefix))?.[1] ?? "Abrir"
