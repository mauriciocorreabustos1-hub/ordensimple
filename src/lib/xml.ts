/**
 * Lector de XML mínimo para los archivos del SII. A propósito no entiende DTD ni entidades propias: así un archivo
 * armado para atacar (entidades que se expanden o que leen archivos) se rechaza en vez de procesarse.
 */
export type XmlNode = { name: string; children: XmlNode[]; text: string }

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name] ?? all
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
  })

export function parseXml(source: string): XmlNode {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new XmlError("El archivo trae definiciones que no se aceptan.")
  const root: XmlNode = { name: "", children: [], text: "" }
  const stack = [root]
  // Con “y” cada pieza empieza justo donde terminó la anterior, y la etiqueta se lee de una sola forma y con tope:
  // un archivo torcido falla enseguida en vez de hacer que se pruebe una y otra vez.
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w.:-]{1,100})(?![\w.:-])((?:"[^"]*"|'[^']*'|[^<>"']){0,2000})>|([^<]+)/y
  let nodes = 0
  let end = 0
  for (let m = re.exec(source); m; m = re.exec(source)) {
    end = re.lastIndex
    const top = stack[stack.length - 1]
    if (m[1] !== undefined) top.text += m[1]
    else if (m[5] !== undefined) top.text += decode(m[5])
    else if (m[3]) {
      const name = m[3].replace(/^.*:/, "")
      if (m[2]) {
        if (stack.length < 2 || top.name !== name) throw new XmlError("El XML está dañado o incompleto.")
        stack.pop()
      } else {
        if (++nodes > 200_000 || stack.length > 40) throw new XmlError("El XML es demasiado grande.")
        const node = { name, children: [], text: "" }
        top.children.push(node)
        if (!m[4].endsWith("/")) stack.push(node)
      }
    }
  }
  if (end !== source.length || stack.length !== 1 || !root.children.length) throw new XmlError("El XML está dañado o incompleto.")
  return root
}

/** Los bytes a texto: el SII usa ISO-8859-1, pero algunos programas guardan en UTF-8. */
export function xmlText(buf: Uint8Array) {
  const head = new TextDecoder("latin1").decode(buf.subarray(0, 200))
  const text = /encoding=["']utf-?8/i.test(head) ? new TextDecoder("utf-8").decode(buf) : new TextDecoder("windows-1252").decode(buf)
  return text.replace(/^(?:\ufeff|ï»¿)/, "").trim()
}

export const child = (n: XmlNode | undefined, name: string) => n?.children.find((c) => c.name === name)
export const childrenOf = (n: XmlNode | undefined, name: string) => n?.children.filter((c) => c.name === name) ?? []
export const textOf = (n: XmlNode | undefined, name: string) => child(n, name)?.text.trim() || null

/** Todos los nodos con ese nombre, a cualquier profundidad. */
export function findAll(n: XmlNode, name: string): XmlNode[] {
  return n.children.flatMap((c) => (c.name === name ? [c] : findAll(c, name)))
}
