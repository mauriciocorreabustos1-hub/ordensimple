import { createHmac, timingSafeEqual } from "node:crypto"

const TOLERANCE_MS = 5 * 60_000

/** Comprueba la firma de un aviso de Resend (formato Svix). Sin firma válida y reciente, el aviso no se lee. */
export function verifySvix(secret: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, body: string, now = Date.now()) {
  const { id, timestamp, signature } = headers
  if (!id || !timestamp || !signature || !/^\d{9,11}$/.test(timestamp)) return false
  if (Math.abs(now - Number(timestamp) * 1000) > TOLERANCE_MS) return false
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64")
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest()
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",")
    const given = Buffer.from(value ?? "", "base64")
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected)
  })
}
