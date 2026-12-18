import { cn } from "@/lib/utils"

export type ThreadMessage = { id: string; body: string; author: string; fromTeam: boolean; at: string }

/** Conversación de una consulta: la ven igual el negocio (Ayuda) y el equipo (panel). */
export function TicketThread({ messages }: { messages: ThreadMessage[] }) {
  return (
    <ol className="space-y-3">
      {messages.map((m) => (
        <li key={m.id} className={cn("border-l-2 py-0.5 pl-3", m.fromTeam ? "border-primary" : "border-border")}>
          <p className="text-xs text-muted-foreground">
            <span className={cn("font-medium", m.fromTeam ? "text-primary" : "text-foreground")}>{m.author}</span>, {m.at}
          </p>
          <p className="text-sm break-words whitespace-pre-line">{m.body}</p>
        </li>
      ))}
    </ol>
  )
}
