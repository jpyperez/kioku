import { vi } from 'vitest'

export interface CapturedDownload {
  name: string
  blob: Blob
}

/** Intercepta `downloadText`: guarda nome e conteúdo em vez de baixar de verdade. */
export function captureDownloads(): CapturedDownload[] {
  const files: CapturedDownload[] = []
  const blobs = new Map<string, Blob>()
  let n = 0
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    const url = `blob:test-${n++}`
    blobs.set(url, b as Blob)
    return url
  })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = blobs.get(this.href)
    if (blob) files.push({ name: this.download, blob })
  })
  return files
}
