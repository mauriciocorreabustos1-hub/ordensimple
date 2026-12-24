"use client"

import * as React from "react"
import { Loader2, Settings2 } from "lucide-react"
import { toast } from "sonner"
import { AppModal } from "@/components/app/app-modal"
import { Field } from "@/components/app/field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { saveFiscalSettings } from "@/server/actions/fiscal"

type Props = { rut: string; ai: boolean; aiReady: boolean; onDone?: () => void }

/** RUT del negocio y permiso para la lectura con IA. */
export function FiscalSettingsForm({ rut, ai, aiReady, onDone }: Props) {
  const [taxId, setTaxId] = React.useState(rut)
  const [aiOn, setAiOn] = React.useState(ai)
  const [error, setError] = React.useState<string>()
  const [pending, start] = React.useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    start(async () => {
      const r = await saveFiscalSettings({ taxId, ...(aiReady ? { ai: aiOn } : {}) })
      setError(r.ok ? undefined : r.fieldErrors?.taxId?.[0])
      if (!r.ok) return void toast.error(r.message)
      toast.success("Guardado")
      onDone?.()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label="RUT de tu negocio" htmlFor="f-rut" error={error} hint="Con él sabemos si un documento es una compra o una venta tuya. Es el mismo de tus cotizaciones.">
        <Input id="f-rut" value={taxId} onChange={(e) => setTaxId(e.target.value)} maxLength={20} placeholder="76.123.456-7" className="h-11 max-w-60" autoComplete="off" />
      </Field>
      <div className="flex items-start justify-between gap-4">
        <label htmlFor="f-ai" className="space-y-1">
          <span className="block text-sm font-medium">Leer PDF y fotos con IA</span>
          <span className="block text-xs leading-relaxed text-muted-foreground">
            {aiReady
              ? "Al activarlo, las fotos y los PDF que no se puedan leer completos se envían a Anthropic, en Estados Unidos, para transcribir sus datos. Los XML y el registro del SII nunca se envían. Tú revisas todo antes de aprobar."
              : "Todavía no está disponible en OrdenSimple. Mientras tanto, de las fotos se lee el timbre electrónico, y de los PDF también sus cifras y productos. El resto se completa a mano."}
          </span>
        </label>
        <Switch id="f-ai" checked={aiReady && aiOn} disabled={!aiReady} onCheckedChange={setAiOn} className="mt-0.5" />
      </div>
      <Button type="submit" size="lg" className="h-11 w-fit px-6" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Guardar
      </Button>
    </form>
  )
}

export function FiscalSettingsButton(props: Props) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="outline" size="icon" onClick={() => setOpen(true)} aria-label="Ajustes de OrdenFiscal" className="max-sm:flex-none!">
        <Settings2 />
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title="Ajustes de OrdenFiscal" noAutoFocus>
        <FiscalSettingsForm {...props} onDone={() => setOpen(false)} />
      </AppModal>
    </>
  )
}
