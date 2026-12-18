export const TICKET_TOPICS = [
  { value: "duda", label: "No sé cómo hacer algo" },
  { value: "falla", label: "Algo no funciona" },
  { value: "cobro", label: "Mi plan o un cobro" },
  { value: "idea", label: "Tengo una idea" },
] as const
export type TicketTopic = (typeof TICKET_TOPICS)[number]["value"]
export const topicLabel = (value: string) => TICKET_TOPICS.find((t) => t.value === value)?.label ?? value

export const TICKET_STATUS = {
  OPEN: { team: "Por responder", customer: "Esperando respuesta" },
  ANSWERED: { team: "Respondida", customer: "Respondida" },
  CLOSED: { team: "Cerrada", customer: "Cerrada" },
} as const

export const ANNOUNCEMENT_PLANS = { ALL: "Todos los planes", FREE: "Plan Gratis", PAID: "Pro y Empresa" } as const
export const ANNOUNCEMENT_ACTIVITY = {
  ALL: "Todos",
  SELLING: "Vendieron en los últimos 14 días",
  STOPPED: "Dejaron de anotar ventas",
  NEVER: "Nunca anotaron una venta",
} as const
export type AnnouncementPlan = keyof typeof ANNOUNCEMENT_PLANS
export type AnnouncementActivity = keyof typeof ANNOUNCEMENT_ACTIVITY

/** Estados de una suscripción de Mercado Pago, para el panel. */
export const SUB_STATUS: Record<string, string> = { authorized: "Activa", pending: "Pendiente de pago", paused: "Pausada", cancelled: "Cancelada" }
