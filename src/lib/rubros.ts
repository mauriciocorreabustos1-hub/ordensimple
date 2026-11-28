// Páginas por rubro (/rubros/<slug>): qué le sirve a cada tipo de negocio. Cada función dice si es del plan Pro, para no
// prometer de más. Restaurantes tiene su propia página (/restaurantes).

export type RubroFeature = { title: string; text: string; pro?: boolean }

export type Rubro = {
  slug: string
  /** Nombre corto para menús y migas de pan. */
  name: string
  /** <title> (sin la marca: la agrega la plantilla). Máximo ~45 caracteres. */
  metaTitle: string
  /** Máximo 155 caracteres. */
  metaDescription: string
  h1: string
  lead: string
  /** Lo que le complica el día a este negocio. */
  pains: string[]
  features: RubroFeature[]
  faq: { q: string; a: string }[]
  /** Guías y calculadoras que le sirven. */
  related: { href: string; label: string }[]
  /** Pestaña del archivador del inicio (/#rubro-<id>). */
  finderId: string
}

export const RUBROS: Rubro[] = [
  {
    slug: "almacenes",
    name: "Almacenes y minimarkets",
    metaTitle: "Sistema para almacenes y minimarkets",
    metaDescription: "Vende escaneando, lleva el fiado, controla el stock y cuadra la caja desde el celular. El sistema para almacenes y minimarkets de Chile. Empieza gratis.",
    h1: "El sistema para tu almacén o minimarket",
    lead: "Vende escaneando con la cámara del celular, lleva el fiado sin cuaderno, sabe qué se está acabando y cuadra la caja en un minuto.",
    pains: [
      "El fiado anotado en un cuaderno que nadie más entiende",
      "Productos que se acaban justo cuando más se venden",
      "La caja que no cuadra y no sabes por qué",
      "Pan, quesos o verduras sin código de barras",
    ],
    features: [
      { title: "Vende escaneando", text: "Lee el código de barras con la cámara del celular o con un lector de caja. También vendes por kilo, con decimales." },
      { title: "Etiquetas con código", text: "Imprime etiquetas con nombre, precio y código para lo que no trae: pan, quesos, verduras o tus propios productos." },
      { title: "Fiado ordenado", text: "Cuánto te debe cada cliente, sus abonos y un mensaje de cobro por WhatsApp listo para enviar." },
      { title: "Inventario con avisos", text: "El stock baja solo con cada venta y te avisa cuando queda poco o cuando algo está por vencer." },
      { title: "Cierre de caja", text: "Te dice cuánto efectivo debería haber; escribes lo que contaste y sabes al tiro si falta o sobra.", pro: true },
      { title: "Ofertas que se aplican solas", text: "2×1, 3×2, descuentos por categoría o happy hour, sin que tu equipo tenga que acordarse.", pro: true },
      { title: "Tarjeta de sellos", text: "Tus clientes juntan sellos o puntos en su celular y vuelven por el premio.", pro: true },
      { title: "Tu equipo con su cuenta", text: "Cada persona con su usuario, sin ver tus ganancias.", pro: true },
    ],
    faq: [
      { q: "¿Necesito un lector de código de barras?", a: "No. La cámara del celular lee los códigos. Si ya tienes un lector de caja USB o Bluetooth, también funciona." },
      { q: "¿Puedo vender por kilo?", a: "Sí. Marcas el producto como “por kilo”, le pones el precio del kilo y al vender escribes cuánto pesó (por ejemplo, 0,350 kg)." },
      { q: "¿El fiado es gratis?", a: "Sí. Clientes y fiado, con el mensaje de cobro por WhatsApp, están en el plan Gratis." },
      { q: "¿Funciona sin internet?", a: "Si se corta internet mientras vendes, la venta se guarda en el celular y se sube sola cuando vuelve la conexión, sin duplicarse." },
    ],
    related: [
      { href: "/guias/como-llevar-el-fiado", label: "Cómo llevar el fiado sin perder dinero" },
      { href: "/guias/como-hacer-el-cierre-de-caja", label: "Cómo hacer el cierre de caja paso a paso" },
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
    ],
    finderId: "almacen",
  },
  {
    slug: "peluquerias",
    name: "Peluquerías y estética",
    metaTitle: "Agenda para peluquerías, barberías y estética",
    metaDescription: "Agenda por profesional, reservas por internet y recordatorios por WhatsApp. Cobra cada cita y calcula comisiones. Para peluquerías, barberías y estética.",
    h1: "Agenda y reservas para tu peluquería",
    lead: "Tus clientes reservan solos por internet, cada profesional tiene su agenda y al cobrar la cita queda anotada la venta y la comisión de quien atendió.",
    pains: [
      "Contestar WhatsApp todo el día para dar horas",
      "Clientes que olvidan su hora y no llegan",
      "Dos personas agendadas a la misma hora",
      "Sacar a mano la comisión de cada profesional a fin de mes",
    ],
    features: [
      { title: "Agenda por profesional", text: "La agenda del día de cada persona, con tus servicios, su precio y cuánto duran. Sin choques de hora.", pro: true },
      { title: "Reservas por internet", text: "Una página donde tus clientes eligen el servicio y la hora según tu horario de atención.", pro: true },
      { title: "Recordatorio por WhatsApp", text: "Le recuerdas la cita a cada cliente con el mensaje ya escrito.", pro: true },
      { title: "Cobro y comisiones", text: "Cobras la cita con un toque y queda la venta con la comisión de quien atendió.", pro: true },
      { title: "Productos y servicios", text: "Vende también tus productos (tinturas, ceras, cremas) con su stock." },
      { title: "Tarjeta de fidelidad", text: "Sellos o puntos en el celular de tu cliente: a la décima visita, su premio.", pro: true },
      { title: "Cobros con tarjeta", text: "Envía un enlace de pago de Mercado Pago por WhatsApp, aunque no tengas máquina." },
      { title: "Cuánto ganas", text: "Ventas, gastos y lo que te quedó en el día y en el mes." },
    ],
    faq: [
      { q: "¿Mis clientes tienen que descargar una app?", a: "No. Reservan desde una página web en su celular, sin crear cuenta ni descargar nada." },
      { q: "¿Puedo tener varios profesionales?", a: "Sí. Cada cita queda asignada a quien atiende, sin choques de hora, y cada persona de tu equipo entra con su propio usuario." },
      { q: "¿Puedo bloquear horarios?", a: "Sí. Las reservas siguen el horario de atención que configuras, y las horas ocupadas no se pueden tomar dos veces." },
    ],
    related: [
      { href: "/guias/como-calcular-la-ganancia-de-tu-negocio", label: "Cómo calcular la ganancia de tu negocio" },
      { href: "/guias/como-separar-el-dinero-del-negocio", label: "Cómo separar el dinero del negocio y el personal" },
      { href: "/calculadoras/meta-de-ganancia", label: "Calculadora de meta de ganancia" },
    ],
    finderId: "servicios",
  },
  {
    slug: "ferreterias",
    name: "Ferreterías y talleres",
    metaTitle: "Sistema para ferreterías y talleres",
    metaDescription: "Cotizaciones con IVA que tu cliente acepta por enlace, venta por metro y kilo, etiquetas con código y fiado. El sistema para ferreterías y talleres.",
    h1: "El sistema para tu ferretería o taller",
    lead: "Haz cotizaciones en un minuto y envíalas por WhatsApp, vende por metro o por kilo y ten claro qué tienes en bodega.",
    pains: [
      "Presupuestos hechos a mano o en Excel que tardan en salir",
      "No saber si el cliente vio la cotización",
      "Cables, cadenas o clavos que se venden por metro o por kilo",
      "Miles de productos pequeños sin código",
    ],
    features: [
      { title: "Cotizaciones con enlace", text: "Con tu logo y RUT, IVA desglosado, descuento y validez. El cliente la abre, la descarga en PDF y la acepta con un botón.", pro: true },
      { title: "Sabes si la vio", text: "Te avisamos cuando el cliente abre la cotización y cuando la acepta. La vendes con un toque.", pro: true },
      { title: "Venta por metro y kilo", text: "Cables, mangueras, cadenas o clavos al peso, con decimales y el precio por metro o por kilo." },
      { title: "Etiquetas con código", text: "Imprime etiquetas con nombre, precio y código de barras para lo que no lo trae." },
      { title: "Inventario", text: "El stock baja con cada venta y te avisa cuando algo se está acabando." },
      { title: "Fiado a clientes y maestros", text: "Cuánto debe cada cliente y sus abonos, con el cobro por WhatsApp." },
      { title: "Proveedores", text: "Lo que le compras a cada proveedor y lo que les debes.", pro: true },
      { title: "IVA del mes", text: "Cuánto IVA cobraste en tus ventas y cuánto pagaste en tus gastos con factura.", pro: true },
    ],
    faq: [
      { q: "¿La cotización incluye IVA?", a: "Sí. Muestra el neto, el IVA y el total, con tu RUT y tus condiciones." },
      { q: "¿Puedo convertir la cotización en venta?", a: "Sí. Cuando el cliente acepta, la vendes con un toque, con los mismos precios, y se descuenta el stock." },
      { q: "¿Sirve para un taller mecánico?", a: "Sí. Cotizas repuestos y mano de obra, y el cliente la acepta desde su celular." },
    ],
    related: [
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
      { href: "/calculadoras/punto-de-equilibrio", label: "Calculadora de punto de equilibrio" },
    ],
    finderId: "taller",
  },
  {
    slug: "vender-por-whatsapp",
    name: "Vender por WhatsApp",
    metaTitle: "Tienda online para vender por WhatsApp",
    metaDescription: "Tu catálogo con fotos y precios en una página con tu nombre. Los pedidos te llegan por WhatsApp, ordenados y sin comisión por venta.",
    h1: "Tu tienda online para vender por WhatsApp",
    lead: "Tus productos con foto, precio y stock en una página con tu nombre. El cliente arma su pedido y te llega por WhatsApp, listo para despachar.",
    pains: [
      "Mandar fotos y precios uno por uno a cada cliente",
      "Pedidos desordenados entre mensajes y audios",
      "Clientes preguntando “¿y mi pedido?”",
      "Vender algo que ya no tienes en stock",
    ],
    features: [
      { title: "Tu página con tu nombre", text: "ordensimple.cl/tienda/tu-negocio, con tus productos, fotos, precios y descripción.", pro: true },
      { title: "Pedidos por WhatsApp", text: "Retiro o despacho con la dirección del cliente. Sin comisión por venta.", pro: true },
      { title: "Seguimiento del pedido", text: "Tu cliente ve en qué va su pedido en un enlace: recibido, en preparación, listo y entregado.", pro: true },
      { title: "Pago online", text: "Si quieres, que te paguen con tarjeta al pedir, con Mercado Pago.", pro: true },
      { title: "Cupones y ofertas", text: "Cupones con límite de usos y vencimiento, y ofertas que se aplican solas en la tienda.", pro: true },
      { title: "Stock al día", text: "Con un toque el pedido queda como venta y se descuenta el stock." },
      { title: "Aviso al celular", text: "Te avisamos apenas entra un pedido, aunque tengas la app cerrada.", pro: true },
      { title: "Página de enlaces", text: "Junta tu tienda, tu WhatsApp y tus redes en una sola página para tu biografía de Instagram." },
    ],
    faq: [
      { q: "¿Cobran comisión por venta?", a: "No por los pedidos. Si activas el pago online, Mercado Pago cobra su comisión y OrdenSimple un 1 % por pago." },
      { q: "¿Necesito saber de páginas web?", a: "No. Subes tus productos con foto desde el celular y la tienda queda lista con tu nombre." },
      { q: "¿Puedo compartir un producto directo?", a: "Sí. Cada producto tiene su enlace y se ve con su foto, nombre y precio al compartirlo en WhatsApp o redes." },
    ],
    related: [
      { href: "/guias/como-calcular-la-ganancia-de-tu-negocio", label: "Cómo calcular la ganancia de tu negocio" },
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
      { href: "/guias/como-separar-el-dinero-del-negocio", label: "Cómo separar el dinero del negocio y el personal" },
    ],
    finderId: "whatsapp",
  },
  {
    slug: "emprendimientos",
    name: "Emprendimientos que producen",
    metaTitle: "Costeo de recetas para emprendedores",
    metaDescription: "Calcula el costo real de cada producto que haces: tortas, panes, jabones o velas. Precio sugerido, stock de materiales y etiquetas. Gratis.",
    h1: "¿Haces lo que vendes? Calcula su costo real",
    lead: "Para pastelerías, panaderías, comida, jabones, velas, cosmética y artesanía. Anota tus ingredientes con su precio y te decimos cuánto te cuesta cada unidad y a cuánto venderla.",
    pains: [
      "Poner precios “a ojo” o copiando a la competencia",
      "No saber cuánto te cuesta realmente cada torta o cada jabón",
      "Materiales que suben de precio y tu margen que se achica sin darte cuenta",
      "Quedarte sin un ingrediente justo cuando tienes un pedido",
    ],
    features: [
      { title: "Costo por unidad", text: "Ingredientes y materiales en kilos, gramos, litros o unidades, y el costo exacto de cada producto." },
      { title: "Precio sugerido", text: "Elige el margen que quieres ganar y te decimos a cuánto vender." },
      { title: "Stock de materiales", text: "Cuánto te queda de cada material, con aviso antes de que venza." },
      { title: "Se descuenta solo", text: "Al vender, los materiales de la receta se descuentan del stock." },
      { title: "Etiquetas", text: "Etiquetas con nombre, precio y código de barras para tus productos." },
      { title: "Tienda online", text: "Tu catálogo con fotos y pedidos por WhatsApp.", pro: true },
      { title: "Cotizaciones", text: "Para pedidos grandes o eventos: cotización con enlace que el cliente acepta.", pro: true },
      { title: "Cuánto ganas", text: "Ventas, gastos y lo que te quedó en el mes, con la ganancia real de cada producto." },
    ],
    faq: [
      { q: "¿Las recetas son gratis?", a: "Sí. El costo de cada receta y el precio sugerido están en el plan Gratis." },
      { q: "¿Qué pasa si sube el precio de un ingrediente?", a: "Actualizas el precio del ingrediente y el costo de las recetas que lo usan se calcula con el precio nuevo." },
      { q: "¿Sirve para jabones o velas, no solo comida?", a: "Sí. Sirve para cualquier cosa que elabores con materiales: jabones, velas, cosmética, textiles o artesanía." },
    ],
    related: [
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
      { href: "/guias/como-calcular-la-ganancia-de-tu-negocio", label: "Cómo calcular la ganancia de tu negocio" },
      { href: "/calculadoras/punto-de-equilibrio", label: "Calculadora de punto de equilibrio" },
    ],
    finderId: "propio",
  },
]

export const rubroBySlug = (slug: string) => RUBROS.find((r) => r.slug === slug)
