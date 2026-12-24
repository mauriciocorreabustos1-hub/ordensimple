/** Busca el timbre electrónico (PDF417) en una foto de factura, aquí mismo en el equipo. Null si no se alcanza a leer. */
export async function readStamp(image: Blob): Promise<string | null> {
  try {
    const { BarcodeDetector, setZXingModuleOverrides, ZXING_WASM_VERSION } = await import("barcode-detector/ponyfill")
    setZXingModuleOverrides({
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/wasm/zxing_reader-${ZXING_WASM_VERSION}.wasm` : prefix + path),
    })
    const codes = await new BarcodeDetector({ formats: ["pdf417"] }).detect(image)
    return codes.find((c) => c.rawValue.includes("<DD>"))?.rawValue ?? null
  } catch {
    return null
  }
}
