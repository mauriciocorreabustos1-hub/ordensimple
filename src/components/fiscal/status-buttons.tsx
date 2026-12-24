"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { setFiscalStatus } from "@/server/actions/fiscal"

export function StatusButton({ id, to }: { id: string; to: "DISCARDED" | "REVIEW" }) {
  const [pending, start] = React.useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setFiscalStatus(id, to)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {to === "DISCARDED" ? "Descartar" : "Volver a revisión"}
    </Button>
  )
}
