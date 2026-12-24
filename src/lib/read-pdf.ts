import { readStamp } from "@/lib/read-stamp"

const PAGES = 4
const SIDE = 3600
type Piece = { text: string; x: number; y: number; width: number; size: number }

/** Ordena los trozos de texto de una página como se leen: por línea, y con un tabulador donde cambia la columna. */
function toLines(pieces: Piece[]) {
  const rows: Piece[][] = []
  for (const p of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - p.y) <= Math.max(2, p.size * 0.35)) row.push(p)
    else rows.push([p])
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x)
    let line = ""
    let end = 0
    for (const p of row) {
      const gap = p.x - end
      if (line) line += gap > p.size * 1.5 ? "\t" : gap > p.size * 0.15 ? " " : ""
      line += p.text
      end = p.x + p.width
    }
    return line.trim()
  })
}

/**
 * Saca de un PDF su texto y su timbre, aquí mismo en el equipo. Un PDF escaneado no trae texto, pero puede traer el timbre.
 * Null si no se pudo abrir (dañado o con clave): igual se guarda y se completa a mano.
 */
export async function readPdf(file: Blob): Promise<{ text: string; stamp: string | null } | null> {
  let task: { destroy: () => Promise<void> } | undefined
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
    const base = `/wasm/pdf-${pdfjs.version}/`
    pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`
    const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: base, enableXfa: false, verbosity: 0 })
    task = loading
    const doc = await loading.promise
    const lines: string[] = []
    let stamp: string | null = null
    for (let n = 1; n <= Math.min(doc.numPages, PAGES); n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      lines.push(...toLines(content.items.flatMap((i) => ("str" in i && i.str.trim() ? [{ text: i.str, x: i.transform[4], y: i.transform[5], width: i.width, size: i.height || 8 }] : []))))
      if (!stamp) {
        try {
          const size = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(4, SIDE / Math.max(size.width, size.height)) })
          const canvas = document.createElement("canvas")
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          await page.render({ canvas, viewport }).promise
          const image = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"))
          canvas.width = canvas.height = 0
          stamp = image && (await readStamp(image))
        } catch {
          // Sin el dibujo todavía sirve el texto.
        }
      }
      page.cleanup()
    }
    return { text: lines.join("\n"), stamp }
  } catch {
    return null
  } finally {
    await task?.destroy().catch(() => {})
  }
}
