/** Pede ao navegador que não apague o IndexedDB sob pressão de espaço. Nunca lança. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
    if (!storage || typeof storage.persist !== 'function') return false
    return await storage.persist()
  } catch {
    return false
  }
}

/** Registra o service worker (gerado pelo vite-plugin-pwa). Falha silenciosa em dev. */
export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const { registerSW } = await import('virtual:pwa-register')
    registerSW({ immediate: true })
  } catch (e) {
    console.warn('Service worker indisponível', e)
  }
}
