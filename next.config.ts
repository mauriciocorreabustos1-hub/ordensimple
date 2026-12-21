import type { NextConfig } from "next"

// Política de contenido: de dónde puede cargar cosas la página. Si alguien lograra meter un script o un
// formulario falso, el navegador lo bloquea. Fuera del propio sitio solo se permite Mercado Pago (formulario
// de tarjeta y pagos) y Vercel (estadísticas de visitas).
const MP = "https://*.mercadopago.com https://*.mercadopago.cl https://*.mercadolibre.com https://*.mercadolibre.cl https://*.mercadolivre.com https://*.mlstatic.com"
const dev = process.env.NODE_ENV !== "production"
const LINKS_HOST = process.env.LINKS_HOST?.trim() || "links.ordensimple.cl"
const csp = [
  "default-src 'self'",
  // 'unsafe-inline': Next.js escribe pequeños scripts en la página. 'wasm-unsafe-eval': lector de códigos en iPhone.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""} https://sdk.mercadopago.com ${MP} https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  // Fotos de productos guardadas en Vercel Blob.
  `img-src 'self' data: blob: https://*.public.blob.vercel-storage.com ${MP}`,
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self' ${MP} https://api.mercadopago.com https://vitals.vercel-insights.com`,
  // Videos de las páginas de enlaces (solo se cargan cuando la persona toca el video).
  `frame-src 'self' ${MP} https://www.youtube-nocookie.com https://player.vimeo.com`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ")

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Obliga a usar siempre la conexión segura (https) durante 2 años.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La cámara se permite en el propio sitio: la usa el escáner de códigos de barras.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Cada publicación en Vercel tiene su identificador: si alguien tenía la app abierta con una versión anterior,
  // al navegar se recarga sola con la nueva (en vez de fallar al guardar). En local no hace nada.
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
  experimental: {
    // Las fotos llegan ya achicadas desde el teléfono (bajo 600 KB), pero un teléfono con la versión anterior abierta
    // puede mandar una más pesada: con este margen llega al servidor y recibe un aviso claro en vez de fallar.
    serverActions: { bodySizeLimit: "3mb" },
  },
  // La dirección antigua de Vercel lleva al dominio propio (un solo origen para sesiones y buscadores).
  async redirects() {
    return [
      // La portada del subdominio de enlaces lleva al sitio principal.
      { source: "/", has: [{ type: "host", value: LINKS_HOST }], destination: "https://www.ordensimple.cl/", permanent: false },
      {
        source: "/:path*",
        has: [{ type: "host", value: "ordensimple.vercel.app" }],
        destination: "https://www.ordensimple.cl/:path*",
        permanent: true,
      },
    ]
  },
  // OrdenSimple Links con dirección corta: links.ordensimple.cl/minombre muestra la página /l/minombre.
  // Necesita que el dominio esté agregado al proyecto en Vercel (el DNS ya apunta con el comodín *.ordensimple.cl).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/:slug([a-z0-9][a-z0-9-]{1,28}[a-z0-9])", has: [{ type: "host", value: LINKS_HOST }], destination: "/l/:slug" },
      ],
    }
  },
  async headers() {
    // Archivos que no cambian (el nombre lleva la versión) o casi nunca: el navegador los guarda y no los vuelve a bajar.
    const forever = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
    const week = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }]
    return [
      { source: "/:path*", headers: securityHeaders },
      // La vista previa del editor de la tienda se muestra dentro del panel (solo desde el mismo sitio).
      {
        source: "/vista-tienda",
        headers: [
          { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      { source: "/wasm/:file*", headers: forever },
      // El service worker de los avisos: siempre se revisa si hay uno nuevo.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, max-age=0" }, { key: "Service-Worker-Allowed", value: "/" }] },
      { source: "/videos/:file*", headers: week },
      { source: "/brand/:file*", headers: week },
    ]
  },
}

export default nextConfig
