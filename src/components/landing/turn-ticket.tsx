import { SignupLink } from "@/components/landing/signup-link"

/**
 * Cuántos somos, como el número de atención de un almacén: el próximo número (el de quien está mirando la
 * página) en grande, cuántas personas lo usaron este mes y cuántas cuentas hay creadas. Todo el ticket lleva a crear la cuenta.
 */
export function TurnTicket({ users, active = 0 }: { users: number; active?: number }) {
  const next = users + 1
  const number = next < 1000 ? String(next).padStart(3, "0") : next.toLocaleString("es-CL")
  return (
    <SignupLink
      inApp="/dashboard"
      className="group inline-block w-fit drop-shadow-lg"
      aria-label={`${active > 1 ? `${active} personas usaron OrdenSimple en los últimos 30 días y hay` : "Hay"} ${users} cuentas creadas. Crea la tuya: serías el número ${next}.`}
    >
      {/* Muescas a los costados, como los tickets de la máquina de turnos (ver .ticket-notch). */}
      <div className="ticket-notch flex items-stretch bg-[#fbfaf6] text-[#13201c]">
        <div className="flex flex-col justify-center border-r-2 border-dashed border-[#13201c]/20 py-3 pr-4 pl-5">
          <span className="font-mono text-[11px] text-[#5b6b66]">Su número</span>
          <span className="font-mono tabular text-4xl leading-none font-bold tracking-tight text-[#007653] sm:text-5xl">
            N°<span data-count={next}>{number}</span>
          </span>
        </div>
        <div className="flex max-w-[13rem] flex-col justify-center gap-0.5 py-3 pr-5 pl-4 text-sm">
          <span>
            {active > 1 ? (
              <>
                <strong className="tabular">{active.toLocaleString("es-CL")}</strong> personas usaron OrdenSimple en los últimos 30 días.
              </>
            ) : (
              <>
                Ya hay <strong className="tabular">{users.toLocaleString("es-CL")}</strong> cuentas creadas en OrdenSimple.
              </>
            )}
          </span>
          <span className="font-medium text-[#007653] group-hover:underline">El próximo número es el tuyo</span>
        </div>
      </div>
    </SignupLink>
  )
}
