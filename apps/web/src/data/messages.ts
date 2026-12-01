import { DataError } from '@kioku/data'
import { t } from '../strings/pt-BR'

/** Texto de erro para a tela: a mensagem em português do `DataError`, ou a genérica. */
export function messageOf(e: unknown): string {
  return e instanceof DataError ? e.message : t.errors.generic
}
