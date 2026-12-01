import { v7 } from 'uuid'

/**
 * Único ponto do core que lê o relógio (o UUIDv7 embute o instante).
 * Exceção aceita à regra "agora sempre é parâmetro".
 */
export function newId(): string {
  return v7()
}

export function cardId(noteId: string, ordinal: number): string {
  return `${noteId}:${ordinal}`
}
