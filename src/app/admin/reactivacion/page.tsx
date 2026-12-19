import type { Metadata } from "next"
import { AdminView, Block } from "@/components/admin/admin-view"
import { ReactivationResults } from "@/components/admin/reactivation-results"
import { ReactivationSettings } from "@/components/admin/reactivation-settings"
import { SalesReminders, type SegmentCard } from "@/components/admin/sales-reminders"
import { ADMIN_TZ, adminRange } from "@/lib/admin-range"
import { formatDateTime } from "@/lib/dates"
import { requireAdmin } from "@/server/admin"
import { getReactivationResults } from "@/server/queries/campaign-stats"
import { getReminderSegments, REMINDER_SEGMENT_KEYS, REMINDER_SEGMENTS, type ReminderSegment } from "@/server/queries/sales-reminders"
import { getReactivationSettings } from "@/server/reactivation"

export const metadata: Metadata = { title: "Reactivación" }

export default async function ReactivationPage({ searchParams }: PageProps<"/admin/reactivacion">) {
  await requireAdmin()
  const params = await searchParams
  // Desde "Qué revisar": abre el recordatorio para anotar ventas de ese grupo.
  const reminderOpen = (REMINDER_SEGMENT_KEYS as string[]).includes(String(params.recordar)) ? (params.recordar as ReminderSegment) : null
  const range = adminRange(params)
  const [reminders, settings, results, previous] = await Promise.all([getReminderSegments(), getReactivationSettings(), getReactivationResults(range), getReactivationResults(range.previous)])
  const reminderCards: SegmentCard[] = REMINDER_SEGMENT_KEYS.map((key) => ({
    key,
    label: REMINDER_SEGMENTS[key].label,
    hint: REMINDER_SEGMENTS[key].hint,
    count: reminders[key].people.length,
    sample: reminders[key].people.slice(0, 3).map((x) => x.name),
    skipped: reminders[key].skipped,
  }))

  return (
    <AdminView id="reactivacion" range={range}>
      <Block id="resultados" title="Qué lograron" description={`Recordatorios enviados ${range.label}.`}>
        <ReactivationResults rows={results} previous={previous} range={range} tracksDelivery={Boolean(process.env.RESEND_WEBHOOK_SECRET)} />
      </Block>
      <Block title="Enviar a mano" description="El botón del correo abre directo Registrar venta. A nadie le llega más de uno en 7 días.">
        <SalesReminders key={reminderOpen ?? "lista"} segments={reminderCards} autoOpen={reminderOpen} />
      </Block>
      <Block
        title="Automático"
        description="Los mismos recordatorios, sin que tengas que acordarte."
      >
        <ReactivationSettings
          initial={{
            enabled: settings.enabled,
            segments: REMINDER_SEGMENT_KEYS.filter((k) => settings.segments.includes(k)),
            gapDays: settings.gapDays,
            maxPerPerson: settings.maxPerPerson,
            dailyLimit: settings.dailyLimit,
          }}
          groups={REMINDER_SEGMENT_KEYS.map((key) => ({ key, label: REMINDER_SEGMENTS[key].label, hint: REMINDER_SEGMENTS[key].hint }))}
          updated={settings.updatedAt ? `Último cambio: ${formatDateTime(settings.updatedAt, ADMIN_TZ)}, ${settings.updatedBy ?? ""}` : null}
        />
      </Block>
    </AdminView>
  )
}
