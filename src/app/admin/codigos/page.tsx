import type { Metadata } from "next"
import { AdminView, pageParam, Pager } from "@/components/admin/admin-view"
import { LicenseManager, type LicenseAdminData, type LicenseCodeRow } from "@/components/admin/license-manager"
import { ago } from "@/lib/activity-format"
import { ADMIN_TZ } from "@/lib/admin-range"
import { getAppUrl } from "@/lib/app-url"
import { formatDateTime } from "@/lib/dates"
import { maskCode, maskEmail, maskText } from "@/lib/mask"
import { requireAdmin } from "@/server/admin"
import { getLicenseAdmin, LICENSE_FILTERS, type LicenseFilter } from "@/server/queries/licenses"

export const metadata: Metadata = { title: "Códigos Pro" }

export default async function LicensesPage({ searchParams }: PageProps<"/admin/codigos">) {
  await requireAdmin()
  const params = await searchParams
  const licenseFilter = (LICENSE_FILTERS.some((f) => f.value === params.codigos) ? params.codigos : "todos") as LicenseFilter
  const licenseQ = typeof params.codigo === "string" ? params.codigo.trim().slice(0, 60) : ""
  const mlFlash = typeof params.ml === "string" ? params.ml.slice(0, 20) : null
  const page = pageParam(params.pagina)
  const lic = await getLicenseAdmin({ filter: licenseFilter, q: licenseQ, page })
  const when = (d: Date | null) => (d ? formatDateTime(d, ADMIN_TZ) : null)
  const licenseRow = (c: (typeof lic.codes)[number]): LicenseCodeRow => ({
    id: c.id,
    code: maskCode(c.code),
    status: c.status,
    note: c.note,
    createdLabel: formatDateTime(c.createdAt, ADMIN_TZ),
    sentLabel: when(c.sentAt),
    redeemedLabel: when(c.redeemedAt),
    voidedLabel: when(c.voidedAt),
    redeemedByEmail: c.redeemedByEmail && maskEmail(c.redeemedByEmail),
    mlOrderId: c.mlOrderId,
    mlUnit: c.mlUnit,
    lastError: c.lastError,
    sendAttempts: c.sendAttempts,
  })
  const licenseData: LicenseAdminData = {
    counts: lic.counts,
    filter: licenseFilter,
    q: licenseQ,
    matching: lic.matching,
    codes: lic.codes.map(licenseRow),
    review: lic.review.map((o) => ({ id: o.id, reason: o.reviewReason ?? "", buyerNick: o.buyerNick, updatedLabel: formatDateTime(o.updatedAt, ADMIN_TZ), codes: o.codes.map((c) => ({ id: c.id, code: maskCode(c.code), status: c.status })) })),
    waiting: lic.waiting.map((o) => ({ id: o.id, pendingUnits: o.pendingUnits, buyerNick: o.buyerNick })),
    unsent: lic.unsent.map(licenseRow),
    logs: lic.logs.map((l) => ({ id: l.id, kind: l.kind, detail: maskText(l.detail), at: formatDateTime(l.createdAt, ADMIN_TZ) })),
    ml: {
      configured: lic.ml.configured,
      items: lic.ml.items,
      account: lic.ml.account ? { name: lic.ml.account.nickname ?? `vendedor ${lic.ml.account.sellerId}`, connectedBy: lic.ml.account.connectedBy, updatedLabel: ago(lic.ml.account.updatedAt, new Date()) } : null,
      failure: lic.ml.lastFailure?.detail ?? null,
      notifyUrl: `${getAppUrl().startsWith("https://") ? getAppUrl() : "https://www.ordensimple.cl"}/api/mercadolibre/notificaciones`,
    },
    flash: mlFlash,
  }

  return (
    <AdminView id="licencias">
      <LicenseManager data={licenseData} pager={<Pager path="/admin/codigos" params={{ codigos: params.codigos, codigo: params.codigo }} page={page} pages={lic.pages} total={lic.matching} />} />
    </AdminView>
  )
}
