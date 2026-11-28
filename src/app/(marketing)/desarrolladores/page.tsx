import type { Metadata } from "next"
import Link from "next/link"
import { LegalPage, LegalSection } from "@/components/landing/legal"
import { getAppUrl } from "@/lib/app-url"
import { Breadcrumbs } from "@/components/landing/json-ld"

export const metadata: Metadata = {
  title: "API para desarrolladores",
  description: "Conecta tu app con OrdenSimple: lee clientes, ventas, cotizaciones y productos de un negocio y recibe avisos cuando cambian.",
  alternates: { canonical: "/desarrolladores" },
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-xl border border-dashed bg-muted/50 p-4 font-mono text-[13px] leading-relaxed text-foreground">
      <code>{children}</code>
    </pre>
  )
}

const c = (s: string) => <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[13px]">{s}</code>

function Endpoint({ path, children }: { path: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5 rounded-xl border p-4">
      <p className="font-mono text-sm font-medium">
        <span className="mr-2 rounded bg-primary/10 px-1.5 py-0.5 text-primary">GET</span>
        {path}
      </p>
      <div className="text-sm text-muted-foreground">{children}</div>
    </div>
  )
}

export default function DevelopersPage() {
  const base = `${getAppUrl()}/api/v1`
  return (
    <>
    <Breadcrumbs items={[{ name: "API para desarrolladores", path: "/desarrolladores" }]} />
    <LegalPage
      title="API para desarrolladores"
      updated="27 de noviembre de 2026"
      intro={
        <p>
          La API de OrdenSimple permite que otra app (como OrdenCRM) lea los clientes, ventas, cotizaciones y productos de un negocio, y
          reciba un aviso cada vez que cambian. Es de lectura: ninguna app puede modificar ni borrar datos del negocio.
        </p>
      }
    >
      <LegalSection n={1} title="Dirección y clave">
        <p>Todas las rutas parten de:</p>
        <Code>{base}</Code>
        <p>
          El dueño o un administrador del negocio crea la clave en Configuración, sección Integraciones. Empieza con {c("os_live_")}, se muestra
          una sola vez y se puede revocar en cualquier momento. Se envía en cada petición:
        </p>
        <Code>{`Authorization: Bearer os_live_...`}</Code>
        <p>
          Guárdala en tu servidor, nunca en el navegador ni en una app de celular. Si falta o no es válida, la respuesta es {c("401")}:
        </p>
        <Code>{`{ "error": { "codigo": "no_autorizado", "mensaje": "La clave no es válida o fue revocada." } }`}</Code>
      </LegalSection>

      <LegalSection n={2} title="Límites">
        <ul>
          <li>Hasta 120 peticiones por minuto por clave. Al pasarlo, la respuesta es {c("429")} con el encabezado {c("Retry-After")} en segundos.</li>
          <li>Treinta intentos con claves inválidas desde una misma conexión la bloquean por 10 minutos.</li>
          <li>Hasta 10 claves activas y 5 avisos por negocio.</li>
        </ul>
      </LegalSection>

      <LegalSection n={3} title="Paginación y sincronización">
        <p>
          Las listas aceptan {c("page")} (desde 1) y {c("limit")} (de 1 a 200, 50 por defecto). La respuesta trae {c("meta.next_page")}, que es{" "}
          {c("null")} en la última página.
        </p>
        <p>
          Para traer solo lo que cambió, envía {c("updated_since")} con una fecha ISO 8601. Lo recomendable es guardar la hora de tu última
          sincronización y restarle un par de minutos, y actualizar cada registro por su {c("id")} para no duplicarlo.
        </p>
        <Code>{`GET /ordenes?updated_since=2026-11-27T12:00:00Z&page=1&limit=200

{
  "data": [ ... ],
  "meta": { "page": 1, "limit": 200, "total": 37, "next_page": null }
}`}</Code>
      </LegalSection>

      <LegalSection n={4} title="Rutas">
        <div className="space-y-3">
          <Endpoint path="/cuenta">Nombre del negocio, plan, moneda y zona horaria. Sirve para comprobar la clave al conectar.</Endpoint>
          <Endpoint path="/clientes">Clientes guardados del negocio. Filtro: {c("updated_since")}.</Endpoint>
          <Endpoint path="/clientes/{id}">Un cliente. También responde los {c("clc_")} de la sección 5.</Endpoint>
          <Endpoint path="/ordenes">
            Ventas con cliente y cotizaciones. Filtros: {c("updated_since")}, {c("estado")} y {c("cliente_id")}.
          </Endpoint>
          <Endpoint path="/ordenes/{id}">Una venta o cotización.</Endpoint>
          <Endpoint path="/productos">Productos y servicios. Filtro: {c("updated_since")}.</Endpoint>
          <Endpoint path="/productos/{id}">Un producto o servicio.</Endpoint>
        </div>
        <p>Una orden se ve así:</p>
        <Code>{`{
  "id": "cot_cmwwxcidx000118uckbv1f9ay",
  "numero": "COT-14",
  "cliente_id": "cli_cmwlaomzx000vf4ucswqd161i",
  "estado": "en_proceso",
  "moneda": "CLP",
  "subtotal": 10000,
  "descuento": 0,
  "total": 10000,
  "items": [
    { "producto_id": "prd_cmwlaompi000kf4ucxyqhjm8c", "nombre": "Instalación", "cantidad": 2,
      "precio_unitario": 5000, "subtotal": 10000 }
  ],
  "notas": "",
  "creado_en": "2026-11-26T02:19:33.525Z",
  "actualizado_en": "2026-11-26T02:19:33.525Z"
}`}</Code>
      </LegalSection>

      <LegalSection n={5} title="Identificadores y estados">
        <ul>
          <li>{c("cli_")}: cliente guardado en OrdenSimple.</li>
          <li>{c("clc_")}: persona de una cotización que no está guardada en Clientes. Se consulta igual, en {c("/clientes/{id}")}.</li>
          <li>{c("ven_")}: venta con cliente. Siempre está {c("completada")}.</li>
          <li>{c("cot_")}: cotización. Cuando se vende aparece como {c("completada")} y su venta no se repite como {c("ven_")}.</li>
          <li>{c("prd_")}: producto o servicio.</li>
        </ul>
        <p>Estados de una cotización:</p>
        <ul>
          <li>{c("pendiente")}: enviada, sin respuesta.</li>
          <li>{c("en_proceso")}: el cliente la aceptó o la pagó online.</li>
          <li>{c("completada")}: se vendió.</li>
          <li>{c("cancelada")}: el cliente la rechazó.</li>
        </ul>
        <p>Los montos van en la moneda del negocio, como números enteros (en Chile, pesos sin decimales). Las fechas van en UTC.</p>
      </LegalSection>

      <LegalSection n={6} title="Avisos (webhooks)">
        <p>
          Cuando hay un cliente nuevo o una venta o cotización nueva o modificada, OrdenSimple envía un {c("POST")} a la dirección configurada.
          El negocio la agrega en Configuración, sección Integraciones, o tu app la crea con {c("POST /webhooks")}:
        </p>
        <Code>{`POST /webhooks
{ "url": "https://tu-app.com/avisos/ordensimple", "eventos": ["*"], "secreto": "opcional, mínimo 16 caracteres" }`}</Code>
        <p>
          Los eventos son {c("cliente.creado")}, {c("cliente.actualizado")}, {c("orden.creada")}, {c("orden.actualizada")} o {c("*")} para
          todos. Si no envías un secreto, se crea uno y se devuelve solo en esa respuesta. También existen {c("GET /webhooks")} y{" "}
          {c("DELETE /webhooks/{id}")}. Al revocar la clave, los avisos que creó se eliminan.
        </p>
        <p>Cada aviso trae solo el identificador de lo que cambió; los datos se leen con la API:</p>
        <Code>{`POST https://tu-app.com/avisos/ordensimple
X-OrdenSimple-Evento: orden.creada
X-OrdenSimple-Firma: sha256=5d41402abc4b2a76b9719d911017c592...

{ "evento": "orden.creada", "cuenta_id": "cmuyg34g2000304kx3f25v3lo",
  "fecha": "2026-11-27T15:04:05.000Z", "data": { "id": "ven_cmx0..." } }`}</Code>
        <p>Comprueba la firma antes de usar el aviso. En Node:</p>
        <Code>{`import { createHmac, timingSafeEqual } from "node:crypto"

function firmaValida(cuerpo, firma, secreto) {
  const esperada = "sha256=" + createHmac("sha256", secreto).update(cuerpo).digest("hex")
  return firma.length === esperada.length && timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))
}`}</Code>
        <ul>
          <li>Solo se envían a direcciones {c("https")} públicas, en el puerto 443. Las redirecciones no se siguen.</li>
          <li>Tu servidor debe responder con un código 2xx en menos de 8 segundos.</li>
          <li>Si falla, se reintenta a los 2 y a los 8 segundos. Tras 50 fallos seguidos el aviso se pausa; el negocio lo reactiva con “Probar”.</li>
          <li>Los avisos complementan la sincronización: sigue consultando con {c("updated_since")} cada cierto tiempo.</li>
        </ul>
      </LegalSection>

      <LegalSection n={7} title="Contacto">
        <p>
          ¿Dudas o quieres conectar tu app? Escríbenos a{" "}
          <a href="mailto:contacto@ordensimple.cl" className="text-primary underline-offset-4 hover:underline">
            contacto@ordensimple.cl
          </a>
          . El uso de la API se rige por los{" "}
          <Link href="/terminos" className="text-primary underline-offset-4 hover:underline">
            Términos y condiciones
          </Link>{" "}
          y la{" "}
          <Link href="/privacidad" className="text-primary underline-offset-4 hover:underline">
            Política de privacidad
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
    </>
  )
}
