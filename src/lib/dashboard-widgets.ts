/** Secciones del inicio que cada persona puede esconder, en el orden en que aparecen. */
export const DASHBOARD_WIDGETS = [
  { id: "atender", label: "Lo que conviene atender", hint: "Avisos de OrdenRadar, del más urgente al menos." },
  { id: "caja", label: "Tu caja y lo que viene", hint: "Lo que tienes, lo que te deben y tus próximos pagos." },
  { id: "dinero", label: "Tu dinero en el período", hint: "Ventas, cobrado, gastos, flujo de caja y utilidad." },
  { id: "cuenta", label: "La cuenta del mes", hint: "De lo que vendiste a lo que ganaste." },
  { id: "meta", label: "Meta del mes", hint: "Cuánto llevas y cuánto te falta vender por día." },
  { id: "impuestos", label: "Impuestos del mes", hint: "Lo que llevas de IVA o F29." },
  { id: "sucursales", label: "Sucursales", hint: "Cómo va cada una este mes." },
  { id: "consejos", label: "Consejos", hint: "Ideas para vender más o gastar menos." },
  { id: "actividad", label: "Actividad reciente", hint: "Las últimas ventas, gastos, abonos y cambios, y quién los hizo." },
  { id: "graficos", label: "Gráficos", hint: "Últimos 7 días y últimos 6 meses." },
] as const

export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number]["id"]

export const WIDGET_IDS = DASHBOARD_WIDGETS.map((w) => w.id) as DashboardWidget[]
