"use client"

import * as React from "react"
import { FlaskConical } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { setTestAccount } from "@/server/actions/admin-customers"

/** Saca una cuenta de las métricas (o la devuelve). No cambia nada en su negocio. */
export function TestAccountButton({ userId, isTest }: { userId: string; isTest: boolean }) {
  const [pending, start] = React.useTransition()
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      title={isTest ? "Vuelve a contarla en las métricas" : "La saca de las métricas y de los correos masivos. No cambia nada en su negocio."}
      onClick={() =>
        start(async () => {
          const r = await setTestAccount(userId, !isTest)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }
    >
      <FlaskConical />
      {isTest ? "Quitar marca de prueba" : "Es cuenta de prueba"}
    </Button>
  )
}
