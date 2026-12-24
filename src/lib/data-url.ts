export function dataUrlToBlob(dataUrl: string) {
  const [head, body] = dataUrl.split(",")
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? "application/octet-stream" })
}
