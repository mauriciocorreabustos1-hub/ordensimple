import { revalidatePath } from "next/cache"
import { can } from "@/lib/roles"
import { FISCAL_MAX_BYTES, FiscalError, fiscalOpen, importFile } from "@/server/fiscal"
import { requireBusiness } from "@/server/session"

export const maxDuration = 230

const TOO_BIG = "El archivo pesa más de 4 MB."
const fail = (error: string, status: number) => Response.json({ error }, { status })

/** Recibe un archivo, lo lee y deja sus documentos por revisar. No anota gastos ni toca el stock: eso se aprueba aparte. */
export async function POST(request: Request) {
  const ctx = await requireBusiness()
  if (!can(ctx.role, "suppliers:manage")) return fail("No tienes permiso para subir documentos.", 403)
  if (!fiscalOpen(ctx)) return fail("OrdenFiscal es parte del plan Pro, para negocios de Chile.", 403)
  if (Number(request.headers.get("content-length") ?? 0) > FISCAL_MAX_BYTES + 128 * 1024) return fail(TOO_BIG, 413)
  let file: File | null = null
  let stamp: string | null = null
  let text: string | null = null
  try {
    const form = await request.formData()
    const f = form.get("archivo")
    const t = form.get("timbre")
    file = f instanceof File ? f : null
    const x = form.get("texto")
    text = typeof x === "string" ? x : null
    stamp = typeof t === "string" ? t : null
  } catch {
    return fail("No pudimos leer el archivo.", 400)
  }
  if (!file || file.size === 0) return fail("Elige un archivo.", 400)
  if (file.size > FISCAL_MAX_BYTES) return fail(TOO_BIG, 413)
  try {
    const outcome = await importFile(ctx, file.name, Buffer.from(await file.arrayBuffer()), stamp, text)
    revalidatePath("/dashboard/fiscal")
    return Response.json(outcome)
  } catch (error) {
    if (error instanceof FiscalError) return fail(error.message, 422)
    console.error(error)
    return fail("No pudimos leer el archivo. Vuelve a intentarlo.", 500)
  }
}
