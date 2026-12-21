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
    metaTitle: "Punto de venta para almacenes y minimarkets",
    metaDescription: "Vende escaneando, lleva el fiado, controla el stock y cuadra la caja desde el celular. El sistema para almacenes y minimarkets de Chile. Empieza gratis.",
    h1: "El punto de venta para tu almacén o minimarket",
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
    metaTitle: "Sistema de ventas para ferreterías y talleres",
    metaDescription: "Cotizaciones con IVA que tu cliente acepta por enlace, venta por metro y kilo, etiquetas con código y fiado. El sistema para ferreterías y talleres.",
    h1: "El sistema de ventas para tu ferretería o taller",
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
  {
    slug: "botillerias",
    name: "Botillerías",
    metaTitle: "Sistema para botillerías con control de stock",
    metaDescription: "Vende escaneando, controla el stock por botella y por pack, programa ofertas por horario y cuadra cada turno de caja. Para botillerías de Chile.",
    h1: "El sistema para tu botillería",
    lead: "Vende rápido en la hora de más gente, sabe cuántas botellas te quedan de cada una y revisa la caja de cada turno, aunque no hayas estado en el local.",
    pains: [
      "La fila del viernes en la noche y los precios de memoria",
      "Botellas que faltan y nadie sabe desde cuándo",
      "Dos o tres turnos en la misma caja",
      "Quedarte sin hielo o sin bebidas un sábado",
    ],
    features: [
      { title: "Escaneo continuo", text: "La cámara o el lector queda abierto y vas pasando botella tras botella, como en la caja de un supermercado.", pro: true },
      { title: "Botella y pack por separado", text: "Crea la unidad y el pack como dos productos, cada uno con su código, su precio y su stock." },
      { title: "Turnos de caja", text: "Cada persona abre con su sencillo y cuenta al salir. Si falta dinero, sabes en qué turno fue.", pro: true },
      { title: "Ofertas por día y hora", text: "Un 2×1 en bebidas o un descuento de jueves a sábado desde las 20:00: se activa y se apaga solo.", pro: true },
      { title: "Aviso de stock bajo", text: "Pones el mínimo de cada producto y te avisamos antes de que se acabe, para alcanzar a pedir." },
      { title: "Quiebres anotados", text: "Registra las botellas rotas con su motivo y mira cuánto te costaron en el mes.", pro: true },
      { title: "Distribuidores", text: "Lo que le debes a cada distribuidor y cuándo tienes que pagarle.", pro: true },
      { title: "Qué se vende más", text: "Los productos más vendidos y los que más ganancia te dejan, para decidir qué reponer." },
    ],
    faq: [
      { q: "¿Cómo manejo los packs y las unidades sueltas?", a: "Como dos productos distintos, cada uno con su código y su stock. Si abres un pack para vender las latas sueltas, ajustas el stock de ambos: OrdenSimple no convierte el pack en unidades por su cuenta." },
      { q: "¿Mis vendedores ven cuánto gano?", a: "No. Con el plan Pro cada persona entra con su propia cuenta: puede vender y cerrar su turno, pero no ve tus costos, tus ganancias ni tus reportes." },
      { q: "¿OrdenSimple emite la boleta electrónica?", a: "No. Ordena tus ventas, tu stock y tu caja, y entrega un comprobante de venta que no reemplaza la boleta. Las boletas las sigues emitiendo con tu máquina de pago o con el sistema del SII." },
    ],
    related: [
      { href: "/guias/como-hacer-el-cierre-de-caja", label: "Cómo hacer el cierre de caja paso a paso" },
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/calculadoras/comision-tarjetas", label: "Calculadora de comisión de tarjetas" },
    ],
    finderId: "almacen",
  },
  {
    slug: "tiendas-de-ropa",
    name: "Tiendas de ropa y calzado",
    metaTitle: "Sistema para tiendas de ropa y calzado",
    metaDescription: "Etiquetas con código para cada prenda, stock por talla, devoluciones y catálogo con fotos para vender por WhatsApp. Para tiendas de ropa de Chile.",
    h1: "El sistema para tu tienda de ropa",
    lead: "Ponle etiqueta a cada prenda, sabe qué tallas te quedan sin revisar la bodega y muestra tu ropa con fotos a quienes te compran por redes.",
    pains: [
      "Buscar una talla en la bodega con el cliente esperando",
      "Prendas sin etiqueta y precios que cada uno recuerda distinto",
      "Cambios y devoluciones que descuadran el stock",
      "Ropa de la temporada pasada que sigue colgada",
    ],
    features: [
      { title: "Etiquetas para cada prenda", text: "Imprime nombre, precio y código de barras en hojas de stickers A4 o en una impresora de etiquetas." },
      { title: "Stock por talla", text: "Creas cada talla como un producto (por ejemplo, “Polera negra M”) con su código y su stock." },
      { title: "Cambios y devoluciones", text: "Eliges la prenda que vuelve y, si es un cambio, la que se lleva. Se descuenta de las ventas y regresa al stock, o queda como pérdida si llegó dañada." },
      { title: "Catálogo con fotos", text: "Sacas la foto con el celular y la prenda aparece en tu tienda online. Los pedidos te llegan por WhatsApp.", pro: true },
      { title: "Liquidaciones", text: "Un porcentaje de descuento a toda una categoría, con fecha de inicio y de término.", pro: true },
      { title: "Cupones", text: "Códigos de descuento para tu tienda online, con límite de usos y vencimiento.", pro: true },
      { title: "Comisión de cada vendedor", text: "Cuánto vendió cada persona de tu equipo, su meta y su comisión.", pro: true },
      { title: "Margen de cada prenda", text: "Anotas lo que te costó y ves cuánto ganas, también cuando la rebajas." },
    ],
    faq: [
      { q: "¿Puedo manejar tallas y colores?", a: "Sí, creando cada combinación como un producto, por ejemplo “Jeans azul 42”. Todavía no existe una ficha única que agrupe todas las tallas de un modelo. Si tienes muchas combinaciones, necesitarás el plan Pro, porque el plan Gratis llega a 20 productos." },
      { q: "¿Necesito una impresora especial para las etiquetas?", a: "No. Sirve una impresora normal con hojas de stickers A4. Si tienes una impresora de etiquetas, también funciona." },
      { q: "¿Cómo anoto un cambio de talla?", a: "En la venta tocas “Devolver o cambiar”, eliges la prenda que vuelve y la talla que se lleva. El stock de las dos queda al día y ves si hay una diferencia que cobrar o devolver." },
    ],
    related: [
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/rubros/vender-por-whatsapp", label: "Tienda online para vender por WhatsApp" },
    ],
    finderId: "whatsapp",
  },
  {
    slug: "tiendas-de-mascotas",
    name: "Tiendas de mascotas",
    metaTitle: "Sistema para tiendas de mascotas",
    metaDescription: "Vende alimento por saco o por kilo, controla vencimientos y agenda la peluquería canina. El sistema para tiendas de mascotas de Chile.",
    h1: "El sistema para tu tienda de mascotas",
    lead: "Alimento por saco y a granel, snacks y medicamentos con fecha de vencimiento, y la agenda de la peluquería canina en el mismo lugar.",
    pains: [
      "El alimento a granel que se vende “al ojo”",
      "Snacks y antiparasitarios que vencen en la repisa",
      "Las horas de baño y corte anotadas en un papel",
      "Clientes que compran el mismo saco cada mes y un día no vuelven",
    ],
    features: [
      { title: "Alimento a granel", text: "Pones el precio por kilo y al vender escribes el peso, con decimales: 1,5 kg o 0,750 kg." },
      { title: "Aviso de vencimiento", text: "Anotas la próxima fecha de vencimiento de cada producto y te avisamos antes, para venderlo a tiempo." },
      { title: "Código de barras", text: "Vende escaneando sacos, latas y accesorios. Si algo no trae código, te creamos uno." },
      { title: "Agenda de peluquería", text: "Baño, corte o uñas con su precio y duración. Tus clientes reservan su hora por internet.", pro: true },
      { title: "Tarjeta de sellos", text: "Por ejemplo, 10 compras y un premio. El cliente la lleva en su celular y se marca sola al venderle.", pro: true },
      { title: "Historial de cada cliente", text: "Qué te compró cada persona y cuánto te debe, si le fías." },
      { title: "Pedidos por WhatsApp", text: "Un catálogo con fotos donde piden el saco de siempre, con retiro o despacho.", pro: true },
      { title: "Proveedores", text: "Lo que le debes a cada proveedor y cuándo vence el pago.", pro: true },
    ],
    faq: [
      { q: "¿Puedo vender el mismo alimento por saco y por kilo?", a: "Sí, como dos productos: el saco cerrado por unidad y el granel por kilo. Cuando abres un saco, lo descuentas del primero y sumas sus kilos al segundo." },
      { q: "¿Sirve para una veterinaria?", a: "Para la venta, la caja y la agenda de horas, sí. OrdenSimple no lleva fichas clínicas ni recetas de los pacientes." },
      { q: "¿La agenda está en el plan Gratis?", a: "No, la agenda y las reservas por internet son del plan Pro. En Gratis tienes ventas, inventario, avisos de vencimiento, clientes y fiado, con hasta 20 productos." },
    ],
    related: [
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
      { href: "/calculadoras/meta-de-ganancia", label: "Calculadora de meta de ganancia" },
    ],
    finderId: "almacen",
  },
  {
    slug: "carnicerias",
    name: "Carnicerías y fiambrerías",
    metaTitle: "Programa para carnicerías: kilo, despiece y merma",
    metaDescription: "Vende por kilo, calcula la merma y el rendimiento de cada despiece y conoce el costo real de cada corte. Para carnicerías y fiambrerías de Chile.",
    h1: "Controla tu carnicería por kilo, corte y merma",
    lead: "Vende al gramo, anota cada despiece y sabe cuánto te cuesta de verdad cada corte después de huesos, grasa y merma.",
    pains: [
      "No saber cuánto cuesta cada corte después del despiece",
      "Merma que nadie anota y se come la ganancia",
      "El precio del proveedor sube y el tuyo sigue igual",
      "Kilos que no cuadran al final del día",
    ],
    features: [
      { title: "Venta por kilo", text: "Pones el precio del kilo y al vender escribes el peso, hasta el gramo. El total sale solo." },
      { title: "Despiece con rendimiento", text: "Anotas lo que usaste y los cortes que salieron: ves cuánto aprovechaste, cuánto fue merma y el stock de cada corte.", pro: true },
      { title: "Costo real de cada corte", text: "El costo de la pieza se reparte entre los cortes según su precio de venta, con la merma incluida.", pro: true },
      { title: "Combos para el asado", text: "Arma un pack con carne, longaniza y carbón a un solo precio. Al venderlo se descuenta cada producto." },
      { title: "Pedidos a proveedores", text: "Mandas el pedido por WhatsApp y anotas lo que llegó, aunque llegue por partes. El costo queda al día.", pro: true },
      { title: "Fechas de vencimiento", text: "Te avisa lo que está por vencer para que lo vendas antes." },
      { title: "Fiado ordenado", text: "Cuánto te debe cada cliente, sus abonos y el mensaje de cobro por WhatsApp." },
      { title: "Cierre de caja", text: "Compara el efectivo que debería haber con el que contaste.", pro: true },
    ],
    faq: [
      { q: "¿Se conecta con mi balanza?", a: "No por ahora. Escribes el peso que marca la balanza y OrdenSimple calcula el total." },
      { q: "¿Cómo se calcula el costo de cada corte?", a: "El costo de lo que usaste se reparte según el precio de venta de cada corte: los que valen más se llevan una parte mayor. La merma queda incluida, porque también la pagaste." },
      { q: "¿El despiece está en el plan Gratis?", a: "No, es del plan Pro. En Gratis vendes por kilo, controlas el stock de hasta 20 productos, armas combos y llevas el fiado." },
    ],
    related: [
      { href: "/guias/como-controlar-el-inventario", label: "Cómo controlar el inventario de tu negocio" },
      { href: "/guias/como-calcular-la-ganancia-de-tu-negocio", label: "Cómo calcular la ganancia de tu negocio" },
      { href: "/calculadoras/precio-de-venta", label: "Calculadora de precio de venta" },
    ],
    finderId: "almacen",
  },
]

export const rubroBySlug = (slug: string) => RUBROS.find((r) => r.slug === slug)

/** Rubros a los que les sirve una guía o calculadora (los que la tienen en "related"), para enlazarlos desde ahí. */
export const rubrosFor = (href: string) => RUBROS.filter((r) => r.related.some((l) => l.href === href))
