"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { applySellerCode } from "@/server/actions/sellers"

/** "¿Te atendió un vendedor?": el código del vendedor, en Tu plan. */
export function SellerCodeForm() {
  const [code, setCode] = React.useState("")
  const [pending, setPending] = React.useState(false)
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault()
        setPending(true)
        try {
          const r = await applySellerCode(code)
          if (r.ok) toast.success(r.message)
          else toast.error(r.message)
        } finally {
          setPending(false)
        }
      }}
    >
      <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código del vendedor" maxLength={30} autoComplete="off" className="sm:max-w-xs" aria-label="Código del vendedor" />
      <Button type="submit" variant="outline" disabled={pending || code.trim().length < 3}>
        {pending ? <Loader2 className="animate-spin" /> : null} Usar código
      </Button>
    </form>
  )
}
