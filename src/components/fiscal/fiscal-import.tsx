"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, CheckCircle2, FileUp, Loader2, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { dataUrlToBlob } from "@/lib/data-url"
import { isImageFile, shrinkImage } from "@/lib/image-shrink"
import { readPdf } from "@/lib/read-pdf"
import { readStamp } from "@/lib/read-stamp"
import { cn } from "@/lib/utils"

type Outcome = { created: number; updated: number; duplicates: number; skipped: number; foreign: number; id?: string; warning?: string }
type Line = { key: number; name: string; state: "espera" | "leyendo" | "listo" | "aviso" | "error"; text?: string; id?: string }
const MAX = 4 * 1024 * 1024

function describe(o: Outcome) {
  const part = (n: number, one: string, many: string) => (n ? [n === 1 ? `1 ${one}` : `${n} ${many}`] : [])
  if (o.id && o.duplicates && !o.created && !o.updated) return "Ya lo tenías: no se repitió."
  const parts = [
    ...part(o.created, "documento nuevo", "documentos nuevos"),
    ...part(o.updated, "completado", "completados"),
    ...part(o.duplicates, "ya lo tenías", "ya los tenías"),
    ...part(o.skipped, "línea sin documento", "líneas sin documento"),
    ...part(o.foreign, "de otro RUT", "de otro RUT"),
  ]
  return `${parts.join(", ") || "Sin cambios"}.`
}

/** Subir XML, el CSV del registro del SII, PDF o fotos. Se envían de a uno para que un archivo malo no frene al resto. */
export function FiscalImport({ aiOn }: { aiOn: boolean }) {
  const router = useRouter()
  const input = React.useRef<HTMLInputElement>(null)
  const running = React.useRef(false)
  const next = React.useRef(0)
  const [lines, setLines] = React.useState<Line[]>([])
  const [over, setOver] = React.useState(false)
  const busy = lines.some((l) => l.state === "espera" || l.state === "leyendo")
  const put = (key: number, change: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)))

  async function send(file: File): Promise<Partial<Line>> {
    const body = new FormData()
    try {
      if (isImageFile(file)) {
        // El timbre se busca en la foto original, con todo su detalle; lo que se guarda es una copia más liviana.
        const url = await shrinkImage(file, 2400, false, "jpeg", 3 * 1024 * 1024)
        const photo = dataUrlToBlob(url)
        const stamp = (await readStamp(file)) ?? (await readStamp(photo))
        body.append("archivo", photo, `${file.name.replace(/\.[^.]+$/, "")}.jpg`)
        if (stamp) body.append("timbre", stamp)
      } else {
        if (file.size > MAX) return { state: "error", text: "Pesa más de 4 MB." }
        body.append("archivo", file)
        if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
          const pdf = await readPdf(file)
          if (pdf?.stamp) body.append("timbre", pdf.stamp)
          if (pdf?.text) body.append("texto", pdf.text.slice(0, 60_000))
        }
      }
    } catch {
      return { state: "error", text: "No pudimos abrir esa imagen." }
    }
    try {
      const res = await fetch("/dashboard/fiscal/importar", { method: "POST", body })
      const json = (await res.json().catch(() => null)) as (Outcome & { error?: string }) | null
      if (!res.ok || !json || json.error) return { state: "error", text: json?.error ?? "No pudimos leer el archivo." }
      return { state: json.warning ? "aviso" : "listo", text: json.warning ?? describe(json), id: json.id }
    } catch {
      return { state: "error", text: "No hay conexión. Vuelve a subirlo." }
    }
  }

  async function add(files: FileList | null) {
    if (!files?.length || running.current) return
    running.current = true
    const batch = [...files].slice(0, 100).map((file) => ({ file, key: next.current++ }))
    setLines(batch.map(({ file, key }) => ({ key, name: file.name, state: "espera" })))
    try {
      for (const { file, key } of batch) {
        put(key, { state: "leyendo" })
        put(key, await send(file))
      }
    } finally {
      running.current = false
      if (input.current) input.current.value = ""
      router.refresh()
    }
  }

  return (
    <section aria-label="Subir documentos" className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void add(e.dataTransfer.files)
        }}
        className={cn("flex flex-col gap-4 rounded-2xl border border-dashed bg-card p-5 sm:flex-row sm:items-center sm:justify-between", over && "border-primary bg-accent/50")}
      >
        <div className="min-w-0 space-y-1">
          <p className="font-medium">Sube tus facturas</p>
          <p className="max-w-xl text-sm text-muted-foreground">
            El XML de la factura, el detalle del Registro de Compras y Ventas (CSV) que descargas en sii.cl, un PDF o una foto.
            {aiOn ? "" : " De las fotos se lee el timbre electrónico y de los PDF, además, sus cifras. Los productos solo vienen en el XML."}
          </p>
        </div>
        <Button size="lg" className="h-11 shrink-0 px-5" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <FileUp />}
          {busy ? "Leyendo" : "Elegir archivos"}
        </Button>
        <input ref={input} type="file" multiple hidden aria-label="Archivos de facturas" accept=".xml,.csv,.gz,.pdf,image/*,.heic,.heif" onChange={(e) => void add(e.target.files)} />
      </div>
      {lines.length ? (
        <ul aria-live="polite" className="divide-y rounded-2xl border bg-card text-sm">
          {lines.map((l) => (
            <li key={l.key} className="flex items-start gap-3 px-4 py-2.5">
              <span className="mt-0.5 shrink-0">
                {l.state === "listo" ? <CheckCircle2 className="size-4 text-success" /> : l.state === "aviso" ? <AlertTriangle className="size-4 text-warning" /> : l.state === "error" ? <XCircle className="size-4 text-danger" /> : <Loader2 className={cn("size-4 text-muted-foreground", l.state === "leyendo" && "animate-spin")} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{l.name}</p>
                {l.text ? <p className="text-muted-foreground">{l.text}</p> : null}
              </div>
              {l.id ? (
                <Link href={`/dashboard/fiscal/${l.id}`} className="shrink-0 py-0.5 font-medium text-primary hover:underline">
                  Revisar
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
