const KEY = 'kioku.lastDeck'

export function getLastDeckId(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}

export function setLastDeckId(id: string): void {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // sem armazenamento: o padrão volta a ser o primeiro baralho
  }
}
