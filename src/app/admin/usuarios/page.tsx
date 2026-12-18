import type { Metadata } from "next"
import Link from "next/link"
import { Download, Mail, NotebookPen, Search } from "lucide-react"
import { AdminView, pageParam, Pager } from "@/components/admin/admin-view"
import { DeleteUserDialog } from "@/components/admin/delete-user-dialog"
import { ExtrasDialog } from "@/components/admin/extras-dialog"
import { PlanDialog } from "@/components/admin/plan-dialog"
import { Reveal } from "@/components/admin/reveal"
import { RemindUserButton } from "@/components/admin/sales-reminders"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ago, device } from "@/lib/activity-format"
import { ADMIN_TZ } from "@/lib/admin-range"
import { formatMoney, formatNumber } from "@/lib/currency"
import { formatDate, formatDateTime } from "@/lib/dates"
import { maskEmail } from "@/lib/mask"
import { effectivePlan, PLANS } from "@/lib/plans"
import { ROLE_LABEL } from "@/lib/roles"
import { originLabel } from "@/lib/signup-source"
import { cn } from "@/lib/utils"
import { adminEmailSet, requireAdmin } from "@/server/admin"
import { ACTIVITY_FILTERS, countUsersByRole, getBusinessActivity, listAdminUsers, ROLE_FILTERS, type ActivityFilter, type AdminUserRow, type RoleFilter } from "@/server/queries/admin"
import type { ReminderSegment } from "@/server/queries/sales-reminders"

export const metadata: Metadata = { title: "Usuarios" }

const clp = (n: number) => formatMoney(n, "CLP")
const longDate = (d: Date) => formatDate(d, ADMIN_TZ, { day: "numeric", month: "long", year: "numeric" })

function lastSeen(u: AdminUserRow, now: Date) {
  const at = u.lastActiveAt ?? u.sessions[0]?.updatedAt
  return at ? { label: ago(at, now), title: formatDateTime(at, ADMIN_TZ), days: (now.getTime() - at.getTime()) / 86_400_000 } : null
}

export default async function UsersPage({ searchParams }: PageProps<"/admin/usuarios">) {
  await requireAdmin()
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : ""
  const page = pageParam(params.pagina)
  const activity = (ACTIVITY_FILTERS.some((a) => a.value === params.actividad) ? params.actividad : "todos") as ActivityFilter
  const role = (ROLE_FILTERS.some((r) => r.value === params.rol) ? params.rol : "todos") as RoleFilter
  const [users, roleCounts, adminEmails] = await Promise.all([listAdminUsers({ q: q || undefined, page, activity, role }), countUsersByRole(), adminEmailSet()])
  const usage = await getBusinessActivity([...new Set(users.rows.flatMap((u) => (u.memberships[0] ? [u.memberships[0].business.id] : [])))])
  const now = new Date()
  const filterHref = (a: ActivityFilter, r: RoleFilter) =>
    `/admin/usuarios?${new URLSearchParams({ ...(q ? { q } : {}), ...(a !== "todos" ? { actividad: a } : {}), ...(r !== "todos" ? { rol: r } : {}) })}`

  return (
    <AdminView id="usuarios">
      <div className="space-y-4">
          <form className="flex flex-wrap gap-2" action="/admin/usuarios" role="search">
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" defaultValue={q} placeholder="Buscar por nombre o correo" aria-label="Buscar usuarios por nombre o correo" className="h-9 w-full pl-9 sm:w-72" />
            </div>
            {activity !== "todos" ? <input type="hidden" name="actividad" value={activity} /> : null}
            {role !== "todos" ? <input type="hidden" name="rol" value={role} /> : null}
            <Button type="submit" variant="outline" size="lg" className="max-sm:flex-1">Buscar</Button>
            <Button variant="outline" size="lg" className="max-sm:flex-1" asChild>
              <a
                href={`/admin/usuarios/exportar?${new URLSearchParams({ ...(q ? { q } : {}), ...(activity !== "todos" ? { actividad: activity } : {}), ...(role !== "todos" ? { rol: role } : {}) })}`}
                download
              >
                <Download />
                Excel
              </a>
            </Button>
          </form>
        <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-4">
          <p className="text-sm font-medium text-muted-foreground">Actividad</p>
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_FILTERS.map((a) => (
              <Button key={a.value} variant={activity === a.value ? "default" : "outline"} size="sm" className="rounded-full" asChild>
                <Link prefetch={false} href={filterHref(a.value, role)} aria-current={activity === a.value ? "true" : undefined}>
                  {a.label}
                </Link>
              </Button>
            ))}
          </div>
          <p className="text-sm font-medium text-muted-foreground">Rol</p>
          <div className="flex flex-wrap gap-2">
            {ROLE_FILTERS.map((r) => {
              const on = role === r.value
              return (
                <Button key={r.value} variant={on ? "default" : "outline"} size="sm" className="rounded-full" asChild>
                  <Link prefetch={false} href={filterHref(activity, r.value)} aria-current={on ? "true" : undefined}>
                    {r.label}
                    {r.value !== "todos" ? (
                      <span className={cn("tabular rounded-full px-1.5 text-xs", on ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>
                        {formatNumber(roleCounts[r.value])}
                      </span>
                    ) : null}
                  </Link>
                </Button>
              )
            })}
          </div>
        </div>
        {users.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No se encontraron usuarios.</p>
        ) : (
          <div className="@container grid gap-2">
            {users.rows.map((u) => {
              const m = u.memberships[0]
              const b = m?.business
              const seen = lastSeen(u, now)
              const act = b ? usage.get(b.id) : undefined
              const lastSaleDays = act?.lastSaleAt ? (now.getTime() - act.lastSaleAt.getTime()) / 86_400_000 : null
              const status =
                lastSaleDays !== null && lastSaleDays <= 7
                  ? { label: "Usando la app", cls: "bg-success/12 text-success", dot: "bg-success" }
                  : lastSaleDays !== null
                    ? { label: `Sin vender hace ${Math.floor(lastSaleDays)} días`, cls: "bg-warning/12 text-warning", dot: "bg-warning" }
                    : { label: b ? "Sin ventas aún" : "Sin negocio", cls: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/50" }
              // Qué recordatorio le sirve: configurar el negocio, la primera venta o volver a anotar.
              const reminderFor: ReminderSegment | null = !b
                ? "configurar"
                : m.role !== "OWNER"
                  ? null
                  : b._count.sales === 0
                    ? "primera"
                    : lastSaleDays !== null && lastSaleDays >= 14
                      ? "volver"
                      : null
              const initials = u.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join("")
                .toUpperCase()
              return (
                <article key={u.id} className="overflow-hidden rounded-xl border bg-card">
                  <div className="grid gap-x-6 gap-y-3 p-4 @3xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)_auto] @3xl:items-start">
                    {/* La persona */}
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold",
                          lastSaleDays !== null && lastSaleDays <= 7 ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {initials || "?"}
                      </span>
                      <div className="min-w-0">
                        <Link prefetch={false} href={`/admin/usuarios/${u.id}`} className="block truncate font-semibold hover:text-primary hover:underline">
                          {u.name}
                        </Link>
                        {u.isTest ? <Badge variant="secondary">Cuenta de prueba</Badge> : null}
                        <Reveal kind="correo" id={u.id} masked={maskEmail(u.email)} label={`Ver el correo de ${u.name}`} className="text-sm text-muted-foreground" />
                        {u._count.adminNotes ? (
                          <Link prefetch={false} href={`/admin/usuarios/${u.id}#notas`} className="mt-1 inline-flex items-center gap-1 text-xs text-warning hover:underline">
                            <NotebookPen className="size-3.5" />
                            {u._count.adminNotes} {u._count.adminNotes === 1 ? "nota" : "notas"}
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    {/* El negocio */}
                    <div className="min-w-0 space-y-1.5 text-sm">
                      {b ? (
                        <>
                          <p className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium">{b.name}</span>
                            <Badge variant={effectivePlan(b, now) === "FREE" ? "secondary" : "default"}>{PLANS[effectivePlan(b, now)].name}</Badge>
                            <Badge variant="outline" className={m.role === "OWNER" ? "border-primary/40 text-primary" : m.role === "ADMIN" ? "border-warning/40" : undefined}>
                              {ROLE_LABEL[m.role]}
                            </Badge>
                          </p>
                          {b.plan !== "FREE" && b.planExpiresAt ? (
                            <p className={cn("text-xs", b.planExpiresAt > now ? "text-muted-foreground" : "font-medium text-warning")}>
                              {b.planExpiresAt > now
                                ? `${PLANS[b.plan].name} hasta el ${longDate(b.planExpiresAt)}`
                                : `Su plan ${PLANS[b.plan].name} venció el ${longDate(b.planExpiresAt)}`}
                              {b.planExpiresAt <= now ? (
                                <a href="/admin/planes#vencidos" className="ml-1.5 font-normal text-primary hover:underline">
                                  Recordarle
                                </a>
                              ) : null}
                            </p>
                          ) : null}
                          <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Uso del negocio">
                            {[
                              b.type ?? "Sin rubro",
                              `${formatNumber(b._count.sales)} ${b._count.sales === 1 ? "venta" : "ventas"}`,
                              `${formatNumber(b._count.expenses)} ${b._count.expenses === 1 ? "gasto" : "gastos"}`,
                              `${formatNumber(b._count.products)} productos`,
                              `${formatNumber(b._count.members)} ${b._count.members === 1 ? "persona" : "personas"}`,
                            ].map((t, i) => (
                              <li key={i} className="max-w-full truncate rounded-md bg-muted px-2 py-0.5 tabular-nums">
                                {t}
                              </li>
                            ))}
                            {b.discountPercent ? <li className="rounded-md bg-primary/10 px-2 py-0.5 text-primary">Descuento {b.discountPercent}%</li> : null}
                            {b.extraProducts || b.extraMembers ? (
                              <li className="rounded-md bg-primary/10 px-2 py-0.5 text-primary">
                                Cupos extra: {[b.extraProducts ? `+${b.extraProducts} productos` : null, b.extraMembers ? `+${b.extraMembers} trabajadores` : null].filter(Boolean).join(" y ")}
                              </li>
                            ) : null}
                          </ul>
                          {act?.lastSaleAt ? (
                            <p className="text-xs text-muted-foreground" title={formatDateTime(act.lastSaleAt, ADMIN_TZ)}>
                              Última venta <span className="text-foreground">{ago(act.lastSaleAt, now)}</span>
                              {act.sales30
                                ? `. En 30 días: ${formatNumber(act.sales30)} ventas por ${clp(act.total30)}, en ${act.days30} ${act.days30 === 1 ? "día" : "días"} distintos`
                                : ". Sin ventas en 30 días"}
                            </p>
                          ) : null}
                          {act?.bestProduct ? (
                            <p className="truncate text-xs text-muted-foreground">
                              Producto estrella (90 días): <span className="text-foreground">{act.bestProduct.name}</span>, {formatNumber(act.bestProduct.qty)} u. por{" "}
                              {clp(act.bestProduct.revenue)}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-muted-foreground">Sin negocio (no terminó la configuración)</p>
                      )}
                      {u.memberships.length > 1 ? <p className="text-xs text-muted-foreground">Tiene {u.memberships.length - 1} negocio(s) más</p> : null}
                    </div>

                    {/* Estado */}
                    <p className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium @3xl:justify-self-end", status.cls)}>
                      <span className={cn("size-1.5 rounded-full", status.dot)} aria-hidden />
                      {status.label}
                    </p>
                  </div>

                  {/* Pie: los datos de la cuenta, como el pie de una boleta, y las acciones. */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-dashed bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
                    <span>Registro {formatDate(u.createdAt, ADMIN_TZ)}</span>
                    <span className="first-letter:uppercase">Llegó por {originLabel(u)}</span>
                    <span title={seen?.title}>
                      Activo{" "}
                      <span className={seen && seen.days < 1 ? "font-medium text-success" : seen && seen.days > 14 ? "text-warning" : "text-foreground"}>
                        {seen?.label ?? "nunca"}
                      </span>
                    </span>
                    {device(u.sessions[0]?.userAgent) ? <span>{device(u.sessions[0]?.userAgent)}</span> : null}
                    <span className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                      {reminderFor ? <RemindUserButton userId={u.id} name={u.name} segment={reminderFor} /> : null}
                      {b && m.role === "OWNER" ? (
                        <PlanDialog
                          businessId={b.id}
                          businessName={b.name}
                          currentPlan={effectivePlan(b, now)}
                          expiresLabel={b.planExpiresAt && b.planExpiresAt > now ? longDate(b.planExpiresAt) : null}
                        />
                      ) : null}
                      {b && m.role === "OWNER" ? (
                        <ExtrasDialog
                          businessId={b.id}
                          businessName={b.name}
                          planName={PLANS[effectivePlan(b, now)].name}
                          baseProducts={PLANS[effectivePlan(b, now)].maxProducts}
                          baseMembers={PLANS[effectivePlan(b, now)].maxMembers - 1}
                          extraProducts={b.extraProducts}
                          extraMembers={b.extraMembers}
                        />
                      ) : null}
                      <Button variant="outline" size="sm" asChild>
                        <Link prefetch={false} href={`/admin/correos?para=${u.id}#correo-directo`} aria-label={`Escribirle a ${u.name}`}>
                          <Mail />
                          Escribirle
                        </Link>
                      </Button>
                      {adminEmails.has(u.email.toLowerCase()) ? null : (
                        <DeleteUserDialog
                          userId={u.id}
                          name={u.name}
                          email={maskEmail(u.email)}
                          ownedBusinesses={u.memberships
                            .filter((x) => x.role === "OWNER")
                            .map((x) => ({ name: x.business.name, sales: x.business._count.sales, others: x.business._count.members - 1 }))}
                        />
                      )}
                    </span>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        <Pager path="/admin/usuarios" params={params} page={page} pages={users.pages} total={users.total} />
      </div>
    </AdminView>
  )
}
