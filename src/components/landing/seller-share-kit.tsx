"use client"

import * as React from "react"
import { Check, Copy, Download, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function CopyButton({ value, label, children }: { value: string; label: string; children?: React.ReactNode }) {
  const [done, setDone] = React.useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        } catch {}
      }}
    >
      {done ? <Check /> : <Copy />} {done ? "Copiado" : (children ?? "Copiar")}
    </Button>
  )
}

/** Lo que el vendedor usa para vender: su enlace como etiqueta, su código, el QR y mensajes listos para WhatsApp. */
export function SellerShareKit({ link, code, qr, discount }: { link: string; code: string; qr: string; discount: number }) {
  const offer = discount > 0 ? ` Si te registras con mi enlace, tu primer mes del plan Pro tiene ${discount} % de descuento.` : ""
  const messages = [
    {
      id: "corto",
      label: "Corto",
      text: `Hola, te recomiendo OrdenSimple para ordenar las ventas, la caja y el inventario de tu negocio desde el celular. Es gratis para empezar.${offer} ${link}`,
    },
    {
      id: "almacen",
      label: "Almacén",
      text: `Hola, ¿sigues anotando el fiado en un cuaderno? Con OrdenSimple vendes escaneando con el celular, llevas el fiado y sabes cuánto te quedó cada día.${offer} Créala gratis aquí: ${link}`,
    },
    {
      id: "servicios",
      label: "Con hora",
      text: `Hola, con OrdenSimple tus clientes reservan solos su hora por internet y les llega el recordatorio por WhatsApp. También llevas tus ventas y tu caja.${offer} Pruébalo gratis: ${link}`,
    },
  ]
  const [pick, setPick] = React.useState(messages[0].id)
  const msg = messages.find((m) => m.id === pick) ?? messages[0]

  return (
    <div className="space-y-5">
      {/* El enlace como una etiqueta colgante: agujero, hilo y el código. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="relative flex-1 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 py-3 pr-3 pl-9">
          <span aria-hidden className="absolute top-1/2 left-3 size-3 -translate-y-1/2 rounded-full border-2 border-primary/50 bg-background" />
          <p className="text-xs font-medium text-muted-foreground">Tu enlace</p>
          <p className="truncate font-mono text-sm font-semibold" title={link}>
            {link.replace(/^https?:\/\/(www\.)?/, "")}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Código: <span className="font-mono font-medium text-foreground">{code}</span>
          </p>
        </div>
        <div className="flex gap-2 sm:flex-col">
          <CopyButton value={link} label="Copiar tu enlace">
            Copiar enlace
          </CopyButton>
          <CopyButton value={code} label="Copiar tu código">
            Copiar código
          </CopyButton>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Mensaje para WhatsApp</p>
        <div role="radiogroup" aria-label="Elige un mensaje" className="flex flex-wrap gap-1.5">
          {messages.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={pick === m.id}
              onClick={() => setPick(m.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                pick === m.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="rounded-xl bg-muted/60 p-3 text-sm text-pretty whitespace-pre-line">{msg.text}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <a href={`https://wa.me/?text=${encodeURIComponent(msg.text)}`} target="_blank" rel="noopener">
              <MessageCircle /> Enviar por WhatsApp
            </a>
          </Button>
          <CopyButton value={msg.text} label="Copiar el mensaje">
            Copiar mensaje
          </CopyButton>
        </div>
      </div>

      <div className="flex items-center gap-4 rounded-xl border bg-card p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR generado en el servidor (data URI) */}
        <img src={qr} alt={`Código QR de ${link}`} width={112} height={112} className="size-28 shrink-0 rounded-lg border bg-white p-1" />
        <div className="space-y-2 text-sm">
          <p className="font-medium">Tu QR</p>
          <p className="text-pretty text-muted-foreground">Muéstralo en el celular cuando visites un negocio, o imprímelo: al escanearlo se registran con tu enlace.</p>
          <Button asChild size="sm" variant="outline">
            <a href={qr} download={`ordensimple-${code}.png`}>
              <Download /> Descargar QR
            </a>
          </Button>
        </div>
      </div>
    </div>
  )
}
