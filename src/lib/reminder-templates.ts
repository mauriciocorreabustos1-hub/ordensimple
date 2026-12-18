export type ReminderKey = "configurar" | "primera" | "volver"

/** Texto sugerido de cada recordatorio. A mano se puede cambiar antes de enviar; el automático usa este mismo. */
export const REMINDER_TEMPLATES: Record<ReminderKey, { subject: string; body: string; button: string; where: string }> = {
  configurar: {
    subject: "{nombre}, te falta un paso para ordenar tu negocio",
    body: "Hola, {nombre}:\n\nCreaste tu cuenta en OrdenSimple, pero todavía no configuras tu negocio. Son 2 minutos: el nombre, el rubro y listo.\n\nDespués anotas tus ventas y gastos desde el celular y ves cuánto te queda cada día.",
    button: "Configurar mi negocio",
    where: "Lleva a configurar el negocio.",
  },
  primera: {
    subject: "{nombre}, anota tu primera venta en 10 segundos",
    body: "Hola, {nombre}:\n\n{negocio} ya está listo en OrdenSimple. Falta lo más importante: anotar tu primera venta.\n\nToca el botón, escribe el monto y elige cómo te pagaron. No necesitas cargar productos antes.",
    button: "Anotar mi primera venta",
    where: "Abre directo Registrar venta.",
  },
  volver: {
    subject: "{nombre}, ¿cómo van las ventas de {negocio}?",
    body: "Hola, {nombre}:\n\nHace {dias} días que no anotas ventas en {negocio}. Si vendiste, anótalas ahora: puedes registrar el total del día como una sola venta.\n\nAsí tus números quedan al día y sabes cuánto te quedó este mes.",
    button: "Anotar una venta",
    where: "Abre directo Registrar venta.",
  },
}
