"use client"

import * as React from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { refreshSubscription } from "@/server/actions/admin"

/** Vuelve a preguntarle a Mercado Pago por esta suscripción. No cobra ni cancela. */
export function RefreshSubscription({ id, name }: { id: string; name: string }) {
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      aria-label={`Actualizar la suscripción de ${name} con Mercado Pago`}
      onClick={() =>
        startTransition(async () => {
          const r = await refreshSubscription(id)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
      Actualizar
    </Button>
  )
}
