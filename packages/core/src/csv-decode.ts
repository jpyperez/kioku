/**
 * Decodifica os bytes de um CSV para texto.
 * BOM UTF-16LE (`FF FE`, "Texto Unicode" do Excel) → UTF-16LE; caso contrário tenta UTF-8
 * estrito (BOM removido) e, se os bytes forem inválidos, cai para Windows-1252.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
