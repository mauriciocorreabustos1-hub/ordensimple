/** De qué trata cada anotación del historial (Configuración, sección Historial). */
export const ACTIVITY_AREAS = {
  ventas: "Ventas",
  gastos: "Gastos",
  productos: "Productos",
  stock: "Stock",
  contactos: "Clientes y proveedores",
  finanzas: "Caja y balance",
  equipo: "Equipo",
  ajustes: "Configuración",
} as const
export type ActivityArea = keyof typeof ACTIVITY_AREAS
export const ACTIVITY_AREA_KEYS = Object.keys(ACTIVITY_AREAS) as ActivityArea[]

/** "Precio de $ 1.000 a $ 1.200, stock de 5 a 8": solo lo que de verdad cambió. Vacío si no cambió nada. */
export function changesText(changes: [label: string, before: string, after: string][]) {
  return changes
    .filter(([, before, after]) => before !== after)
    .map(([label, before, after]) => `${label} de ${before} a ${after}`)
    .join(", ")
}

const PREFERENCE_LABEL: Record<string, string> = {
  chargesVat: "cobrar IVA",
  ppmRate: "tasa del PPM",
  vatDueDay: "día de pago del impuesto",
  cardFeeDebit: "comisión de débito",
  cardFeeCredit: "comisión de crédito",
  fiadoDays: "plazo del fiado",
  employeesProductsOnly: "empleados venden solo productos de la lista",
  bookingEnabled: "reservas en línea",
}
const preferenceValue = (key: string, v: unknown) =>
  typeof v === "boolean" ? (v ? "sí" : "no") : key === "ppmRate" ? `${(Number(v) * 100).toLocaleString("es-CL", { maximumFractionDigits: 3 })} %` : key.startsWith("cardFee") ? `${Number(v).toLocaleString("es-CL")} %` : key === "fiadoDays" ? `${v} días` : String(v)

/** Los ajustes que cambian cuentas o permisos. Los demás (mesas, avisos) no se anotan. Null si no cambió ninguno. */
export function preferencesSummary(before: Record<string, unknown>, after: Record<string, unknown>) {
  const text = changesText(Object.keys(PREFERENCE_LABEL).filter((k) => after[k] !== undefined).map((k) => [PREFERENCE_LABEL[k], preferenceValue(k, before[k]), preferenceValue(k, after[k])]))
  return text ? `Cambió la configuración: ${text}` : null
}
