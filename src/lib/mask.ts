// Datos sensibles del panel: se muestran tapados y el valor completo se pide al servidor, que deja registro.

/** "maria.soto@gmail.com" queda "ma•••@gmail.com". */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@")
  if (at < 1) return "•••"
  return `${email.slice(0, at > 3 ? 2 : 1)}•••${email.slice(at)}`
}

/** "OS-PRO-K7QM-4T9X" queda "OS-PRO-••••-4T9X": alcanza para reconocerlo, no para canjearlo. */
export function maskCode(code: string) {
  return code.length > 8 ? `${code.startsWith("OS-PRO-") ? "OS-PRO-" : ""}••••-${code.slice(-4)}` : "••••"
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const CODE_RE = /OS-PRO-[A-Z0-9]{4}-[A-Z0-9]{4}/g

/** Tapa los correos y códigos que vengan dentro de un texto (registros e historiales). */
export function maskText(text: string) {
  return text.replace(CODE_RE, maskCode).replace(EMAIL_RE, maskEmail)
}
