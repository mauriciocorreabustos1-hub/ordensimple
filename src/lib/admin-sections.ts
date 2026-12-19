// Vistas del panel de administración, en el orden del menú lateral.

export const ADMIN_GROUPS = [
  { label: "General", items: ["resumen"] },
  { label: "Clientes", items: ["usuarios", "clientes", "soporte"] },
  { label: "Crecimiento", items: ["activacion", "crecimiento"] },
  { label: "Dinero", items: ["ingresos", "planes", "vendedores", "licencias"] },
  { label: "Mensajes", items: ["reactivacion", "correos", "avisos"] },
  { label: "Plataforma", items: ["sistema", "equipo", "registro"] },
] as const

export type AdminSectionId = (typeof ADMIN_GROUPS)[number]["items"][number]

export const ADMIN_SECTIONS: Record<AdminSectionId, { href: string; label: string; title: string; description: string }> = {
  resumen: { href: "/admin", label: "Resumen", title: "Cómo va OrdenSimple", description: "La foto de hoy, lo que conviene revisar, cómo va el período y las metas del mes. Cada cifra abre su lista." },
  usuarios: { href: "/admin/usuarios", label: "Usuarios", title: "Usuarios", description: "Busca a una persona, mira cómo usa la app, dale un plan o escríbele." },
  clientes: { href: "/admin/clientes", label: "Salud de clientes", title: "Salud de clientes", description: "Cada negocio con un puntaje de 0 a 100 según lo que hace en la app. Primero, los que pagan y están peor." },
  soporte: { href: "/admin/soporte", label: "Soporte", title: "Soporte", description: "Lo que te escriben los clientes desde la app." },
  activacion: { href: "/admin/activacion", label: "Activación", title: "Activación y retención", description: "Hasta dónde llegan las personas nuevas y cuántas siguen vendiendo después." },
  crecimiento: { href: "/admin/crecimiento", label: "Origen y uso", title: "De dónde llegan y qué usan", description: "Por qué anuncio entró cada persona, cuántas avanzaron y qué funciones se usan de verdad." },
  ingresos: { href: "/admin/ingresos", label: "Ingresos", title: "Ingresos", description: "Quién paga de verdad, cuánto entró y si las cuentas calzan." },
  planes: { href: "/admin/planes", label: "Planes y descuentos", title: "Planes y descuentos", description: "Planes vencidos, códigos de descuento, invitaciones y enlaces con días gratis." },
  vendedores: { href: "/admin/vendedores", label: "Vendedores", title: "Vendedores", description: "Personas que traen clientes con su enlace o código y ganan una comisión cuando su cliente paga el plan." },
  licencias: { href: "/admin/codigos", label: "Códigos Pro", title: "Códigos del Plan Pro permanente", description: "Códigos de activación que se venden en Mercado Libre: se entregan solos al comprador y se canjean en Tu plan, sección Canjear código." },
  reactivacion: { href: "/admin/reactivacion", label: "Reactivación", title: "Reactivación", description: "Recordatorios para quienes no partieron o dejaron de anotar ventas, a mano o automáticos." },
  correos: { href: "/admin/correos", label: "Correos", title: "Correos", description: "Promociones, mensajes a personas específicas y el resultado de cada envío." },
  avisos: { href: "/admin/avisos", label: "Avisos en la app", title: "Avisos en la app", description: "Aparecen arriba de la pantalla del dueño y los administradores de cada negocio, hasta que los cierran." },
  sistema: { href: "/admin/sistema", label: "Sistema", title: "Sistema", description: "Cómo está funcionando la plataforma, sus conexiones y los errores registrados." },
  equipo: { href: "/admin/equipo", label: "Administradores", title: "Administradores", description: "Quién puede entrar a este panel." },
  registro: { href: "/admin/registro", label: "Registro", title: "Registro de cambios", description: "Qué se hizo en este panel y quién lo hizo, incluido quién vio datos de clientes." },
}

/** Direcciones de antes (/admin#errores, en correos ya enviados y marcadores) y la vista donde está ahora cada parte. */
export const LEGACY_HASHES: Record<string, string> = {
  usuarios: "/admin/usuarios",
  crecimiento: "/admin/crecimiento",
  planes: "/admin/planes",
  vencidos: "/admin/planes#vencidos",
  codigos: "/admin/planes#codigos",
  invita: "/admin/planes#invita",
  enlaces: "/admin/planes#enlaces",
  ingresos: "/admin/ingresos",
  suscripciones: "/admin/ingresos#suscripciones",
  cobros: "/admin/sistema",
  vendedores: "/admin/vendedores",
  licencias: "/admin/codigos",
  soporte: "/admin/soporte",
  avisos: "/admin/avisos",
  correos: "/admin/correos",
  "recordar-ventas": "/admin/reactivacion",
  "confirmar-correos": "/admin/correos#confirmar-correos",
  promociones: "/admin/correos#promociones",
  "correo-directo": "/admin/correos#correo-directo",
  equipo: "/admin/equipo",
  administradores: "/admin/equipo",
  sistema: "/admin/sistema",
  errores: "/admin/sistema#errores",
  auditoria: "/admin/registro",
}
