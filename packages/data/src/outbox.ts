/**
 * Fila de saída (`outbox`) do sync: cada gravação nas cinco tabelas sincronizáveis anota
 * `(tabela, id)` na mesma transação. O push lê o registro atual, então várias edições viram uma.
 *
 * **Mecanismo: middleware DBCore, não hooks.** Uma transação do Dexie só enxerga as tabelas do seu
 * escopo. Um spike com `hook('creating')` gravando em `outbox` mostrou que, numa escrita implícita
 * (`db.decks.add`) e numa transação explícita só com `decks`, a gravação na fila some sem erro.
 * O middleware resolve as duas pontas no nível do IndexedDB: `transaction()` amplia toda transação
 * `readwrite` que toque uma tabela sincronizável com `outbox`, e `mutate()` dessas tabelas grava na
 * fila pelo DBCore de baixo, usando a mesma transação. Assim nenhuma chamada existente a
 * `db.transaction('rw', [...])` precisa listar `outbox`, e escritas implícitas, `bulkPut`,
 * `delete` e `clear` entram na fila.
 *
 * **Ordem e contador:** `n` vem de um contador global (maior `n` da fila + 1, pelo índice `n`).
 * Ele sobe a cada captura da mesma chave e dá a ordem de inserção (da última captura) em
 * `listOutbox`. Como o `n` da própria chave está na fila, uma recaptura sempre recebe `n` maior que
 * o enviado, que é o que `ackOutbox` compara.
 */
import type { SyncTable } from '@kioku/core'
import type {
  DBCore,
  DBCoreKeyRange,
  DBCoreMutateRequest,
  DBCoreMutateResponse,
  DBCoreRangeType,
  DBCoreTable,
  DBCoreTransaction,
  Middleware,
} from 'dexie'
import type { Ctx } from './ctx'
import type { KiokuDb } from './db'

export interface OutboxRow {
  key: string
  table: SyncTable
  id: string
  n: number
}

const SYNC_TABLES: readonly SyncTable[] = ['decks', 'notes', 'reviewLogs', 'dayMarks', 'settings']
const OUTBOX = 'outbox'

function isSyncTable(name: string): name is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(name)
}

/** Transações (do DBCore) cujas gravações não entram na fila. */
const suppressed = new WeakSet<DBCoreTransaction>()

/** `DBCoreRangeType.Any` (enum `const` do Dexie, inacessível com `verbatimModuleSyntax`). */
const ANY_RANGE: DBCoreKeyRange = { type: 3 as DBCoreRangeType, lower: undefined, upper: undefined }

function rowsFor(table: SyncTable, ids: readonly string[], lastN: number): OutboxRow[] {
  return ids.map((id, i) => ({ key: `${table}:${id}`, table, id, n: lastN + i + 1 }))
}

// No caminho do middleware não há `async`/`await`: o Dexie guarda o contexto da transação (zona
// PSD) nas suas próprias promises, e um `await` nativo o perde (o middleware de observabilidade
// abaixo lê `PSD.trans`). Por isso tudo é encadeado com `.then` das promises do DBCore.

function lastN(outbox: DBCoreTable, trans: DBCoreTransaction): Promise<number> {
  const index = outbox.schema.getIndexByKeyPath('n')
  if (!index) throw new Error('outbox sem índice n')
  return outbox
    .query({ trans, values: true, limit: 1, direction: 'prev', query: { index, range: ANY_RANGE } })
    .then(({ result }) => (result[0] as OutboxRow | undefined)?.n ?? 0)
}

function enqueue(
  outbox: DBCoreTable,
  trans: DBCoreTransaction,
  table: SyncTable,
  keys: readonly unknown[],
): Promise<unknown> {
  const ids = [...new Set(keys.filter((k) => k !== undefined).map(String))]
  if (ids.length === 0) return Promise.resolve()
  return lastN(outbox, trans).then((n) =>
    outbox.mutate({ type: 'put', trans, values: rowsFor(table, ids, n) }),
  )
}

/** Grava pelo DBCore de baixo e devolve a resposta junto com as chaves primárias afetadas. */
function mutateWithKeys(
  table: DBCoreTable,
  req: DBCoreMutateRequest,
): Promise<[DBCoreMutateResponse, readonly unknown[]]> {
  if (req.type === 'deleteRange') {
    return table
      .query({
        trans: req.trans,
        values: false,
        query: { index: table.schema.primaryKey, range: req.range },
      })
      .then(({ result }) => table.mutate(req).then((res) => [res, result]))
  }
  return table.mutate(req).then((res) => {
    if (req.type === 'delete') return [res, req.keys]
    return [res, res.results ?? req.keys ?? []]
  })
}

export const outboxMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'outbox',
  create(down) {
    return {
      ...down,
      transaction(stores, mode, options) {
        const widen = mode === 'readwrite' && stores.some(isSyncTable) && !stores.includes(OUTBOX)
        return down.transaction(widen ? [...stores, OUTBOX] : stores, mode, options)
      },
      table(name) {
        const table = down.table(name)
        if (!isSyncTable(name)) return table
        return {
          ...table,
          mutate(req) {
            if (suppressed.has(req.trans)) return table.mutate(req)
            return mutateWithKeys(table, req).then(([res, keys]) =>
              enqueue(down.table(OUTBOX), req.trans, name, keys).then(() => res),
            )
          },
        }
      },
    }
  },
}

/** Até `limit` linhas, da captura mais antiga para a mais recente. */
export async function listOutbox(ctx: Ctx, limit: number): Promise<OutboxRow[]> {
  return ctx.db.outbox.orderBy('n').limit(limit).toArray()
}

/** Remove cada linha enviada só se ela não foi recapturada desde então (mesmo `n`). */
export async function ackOutbox(ctx: Ctx, sent: OutboxRow[]): Promise<void> {
  const { db } = ctx
  await db.transaction('rw', db.outbox, async () => {
    const current = await db.outbox.bulkGet(sent.map((r) => r.key))
    const done = sent.filter((r, i) => current[i]?.n === r.n).map((r) => r.key)
    await db.outbox.bulkDelete(done)
  })
}

/** Enfileira todos os registros das cinco tabelas sincronizáveis (adoção do banco local). */
export async function enqueueAll(ctx: Ctx): Promise<void> {
  const { db } = ctx
  const tables = SYNC_TABLES.map((t) => db.table(t))
  await db.transaction('rw', [...tables, db.outbox], async () => {
    let n = (await db.outbox.orderBy('n').last())?.n ?? 0
    for (const table of SYNC_TABLES) {
      const ids = (await db.table(table).toCollection().primaryKeys()).map(String)
      const rows = rowsFor(table, ids, n)
      n += rows.length
      await db.outbox.bulkPut(rows)
    }
  })
}

/**
 * Roda `fn` numa transação `rw` com todas as tabelas, cujas gravações não entram na fila (dados
 * vindos do servidor). Gravações de outras transações continuam entrando. Como toda transação do
 * IndexedDB, ela fecha se `fn` esperar algo fora do banco (ex.: `fetch`). Não pode ser chamada
 * dentro de outra transação: suprimiria a transação externa inteira.
 */
export function captureSuppressed<T>(db: KiokuDb, fn: () => Promise<T>): Promise<T> {
  return db.transaction('rw', db.tables, (tx) => {
    if (tx.parent) throw new Error('captureSuppressed não pode rodar dentro de outra transação')
    suppressed.add(tx.idbtrans as unknown as DBCoreTransaction)
    return fn()
  })
}
