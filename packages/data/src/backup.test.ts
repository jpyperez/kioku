import { type DayMark, metDaysFromMarks, type Note, type ReviewLog } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { type Backup, exportBackup, importBackup } from './backup'
import { LOCAL_USER_ID } from './ctx'
import { createDeck, deleteDeck } from './decks'
import { DataError } from './errors'
import { createNote, deleteNote, updateNote } from './notes'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const HOUR = 3_600_000
type TestCtx = ReturnType<typeof createTestCtx>

async function seeded() {
  const ctx = createTestCtx()
  await saveSettings(ctx, {
    timezone: 'America/Sao_Paulo',
    dayRolloverHour: 4,
    dailyGoal: { target: 1, orClearDue: false },
  })
  const deck = await createDeck(ctx, 'Bio')
  const gone = await createDeck(ctx, 'Velho')
  const n1 = await createNote(ctx, {
    deckId: deck.id,
    type: 'ida_e_volta',
    front: 'a',
    back: 'b',
    tags: ['x'],
  })
  const n2 = await createNote(ctx, {
    deckId: deck.id,
    type: 'basico',
    front: 'c',
    back: 'd',
    tags: [],
  })
  ctx.advance(HOUR)
  await reviewCard(ctx, `${n1.id}:0`, 3, 1000)
  await reviewCard(ctx, `${n2.id}:0`, 1, 500)
  await deleteNote(ctx, n2.id)
  await deleteDeck(ctx, gone.id)
  return { ctx, deck, n1, n2 }
}

async function tables(ctx: TestCtx) {
  const { db } = ctx
  return {
    decks: await db.decks.toArray(),
    notes: await db.notes.toArray(),
    reviewLogs: await db.reviewLogs.toArray(),
    dayMarks: await db.dayMarks.toArray(),
    settings: await db.settings.toArray(),
    cardState: await db.cardState.toArray(),
    // `fsrsParamsKey` é anotação interna da reconstrução do cardState, não dado do backup.
    meta: (await db.meta.toArray()).filter((m) => m.key !== 'fsrsParamsKey'),
  }
}

const withoutExportedAt = ({ exportedAt: _, ...rest }: Backup) => rest

function baseBackup(over: Partial<Backup> = {}): Backup {
  return {
    formatVersion: 1,
    exportedAt: 0,
    decks: [],
    notes: [],
    reviewLogs: [],
    dayMarks: [],
    settings: null,
    ...over,
  }
}

const note = (over: Partial<Note> = {}): Note => ({
  id: 'n1',
  userId: LOCAL_USER_ID,
  deckId: 'd1',
  type: 'basico',
  front: 'f',
  back: 'b',
  tags: [],
  createdAt: 1,
  updatedAt: 100,
  deletedAt: null,
  ...over,
})

const log = (over: Partial<ReviewLog> = {}): ReviewLog => ({
  id: 'l1',
  userId: LOCAL_USER_ID,
  cardId: 'n1:0',
  rating: 3,
  reviewedAt: 10,
  durationMs: 100,
  studyDay: '2026-01-05',
  ...over,
})

describe('exportBackup', () => {
  it('inclui apagados e settings; exclui cardState e meta', async () => {
    const { ctx, n2 } = await seeded()
    await ctx.db.meta.put({ key: 'k', value: 1 })
    const b = await exportBackup(ctx)
    expect(b.formatVersion).toBe(1)
    expect(b.exportedAt).toBe(ctx.now())
    expect(b.decks).toHaveLength(2)
    expect(b.decks.some((d) => d.deletedAt !== null)).toBe(true)
    expect(b.notes.find((n) => n.id === n2.id)?.deletedAt).not.toBeNull()
    expect(b.reviewLogs).toHaveLength(2)
    expect(b.dayMarks).toHaveLength(1)
    expect(b.settings?.timezone).toBe('America/Sao_Paulo')
    expect(Object.keys(b).sort()).toEqual([
      'dayMarks',
      'decks',
      'exportedAt',
      'formatVersion',
      'notes',
      'reviewLogs',
      'settings',
    ])
  })

  it('banco vazio: settings null', async () => {
    const b = await exportBackup(createTestCtx())
    expect(b.settings).toBeNull()
    expect(b.decks).toEqual([])
  })
})

describe('importBackup', () => {
  it('round-trip: exportar, importar num banco novo e exportar de novo dá o mesmo backup', async () => {
    const { ctx } = await seeded()
    const original = await exportBackup(ctx)
    await ctx.db.delete()
    const fresh = createTestCtx(ctx.now() + HOUR)
    const counts = await importBackup(fresh, JSON.parse(JSON.stringify(original)))
    expect(counts).toEqual({
      decks: original.decks.length,
      notes: original.notes.length,
      reviewLogs: original.reviewLogs.length,
      dayMarks: original.dayMarks.length,
    })
    expect(withoutExportedAt(await exportBackup(fresh))).toEqual(withoutExportedAt(original))
  })

  it('backup antigo, sem position nos baralhos, importa como baralho não ordenado', async () => {
    const ctx = createTestCtx()
    const velho = { id: 'd', userId: 'u', name: 'Antigo', updatedAt: 1, deletedAt: null }
    await importBackup(ctx, baseBackup({ decks: [velho] }))
    expect((await ctx.db.decks.get('d'))?.position).toBeNull()
  })

  it('position inválida no backup é recusada', async () => {
    const ctx = createTestCtx()
    for (const position of [-1, 1.5, 'x']) {
      const deck = { id: 'd', userId: 'u', name: 'A', position, updatedAt: 1, deletedAt: null }
      await expect(
        importBackup(ctx, baseBackup({ decks: [deck as never] })),
      ).rejects.toBeInstanceOf(DataError)
    }
  })

  const invalids: [string, unknown][] = [
    ['null', null],
    ['objeto vazio', {}],
    ['formatVersion 2', { ...baseBackup(), formatVersion: 2 }],
    ['log com rating 9', baseBackup({ reviewLogs: [{ ...log(), rating: 9 as 1 }] })],
    // Limites do servidor: um registro que ele recusaria travaria o sync deste aparelho.
    ['durationMs fracionário', baseBackup({ reviewLogs: [log({ durationMs: 1.5 })] })],
    ['durationMs negativo', baseBackup({ reviewLogs: [log({ durationMs: -1 })] })],
    ['durationMs acima de int4', baseBackup({ reviewLogs: [log({ durationMs: 2_147_483_648 })] })],
    ['reviewedAt negativo', baseBackup({ reviewLogs: [log({ reviewedAt: -1 })] })],
    ['updatedAt fracionário', baseBackup({ notes: [note({ updatedAt: 100.5 })] })],
    ['createdAt negativo', baseBackup({ notes: [note({ createdAt: -5 })] })],
    ['deletedAt fracionário', baseBackup({ notes: [note({ deletedAt: 1.5 })] })],
    ['front acima de 100 000', baseBackup({ notes: [note({ front: 'x'.repeat(100_001) })] })],
    ['back acima de 100 000', baseBackup({ notes: [note({ back: 'x'.repeat(100_001) })] })],
    [
      '51 etiquetas',
      baseBackup({ notes: [note({ tags: Array.from({ length: 51 }, (_, i) => `t${i}`) })] }),
    ],
    ['etiqueta com 201 caracteres', baseBackup({ notes: [note({ tags: ['t'.repeat(201)] })] })],
    ['NUL no front', baseBackup({ notes: [note({ front: 'a\u0000b' })] })],
    ['surrogate solto no back', baseBackup({ notes: [note({ back: 'a\uD800' })] })],
    ['id com 101 caracteres', baseBackup({ notes: [note({ id: 'x'.repeat(101) })] })],
    ['cardId com 101 caracteres', baseBackup({ reviewLogs: [log({ cardId: 'c'.repeat(101) })] })],
    [
      'nome de baralho com 501 caracteres',
      baseBackup({
        decks: [{ id: 'd', userId: 'u', name: 'x'.repeat(501), updatedAt: 1, deletedAt: null }],
      }),
    ],
    [
      'nome de baralho com surrogate solto',
      baseBackup({
        decks: [{ id: 'd', userId: 'u', name: '\uDC00', updatedAt: 1, deletedAt: null }],
      }),
    ],
    [
      'goalMetAt fracionário',
      baseBackup({ dayMarks: [{ id: 'm', userId: 'u', studyDay: '2026-01-05', goalMetAt: 1.5 }] }),
    ],
    [
      'newPerDay acima de int4',
      {
        ...baseBackup(),
        settings: {
          userId: 'u',
          timezone: 'UTC',
          dayRolloverHour: 4,
          dailyGoal: { target: 20, orClearDue: true },
          targetRetention: 0.9,
          newPerDay: 2_147_483_648,
          fsrsParams: null,
          reminderAt: null,
          updatedAt: 1,
        },
      },
    ],
    [
      'settings.updatedAt negativo',
      {
        ...baseBackup(),
        settings: {
          userId: 'u',
          timezone: 'UTC',
          dayRolloverHour: 4,
          dailyGoal: { target: 20, orClearDue: true },
          targetRetention: 0.9,
          newPerDay: 20,
          fsrsParams: null,
          reminderAt: null,
          updatedAt: -1,
        },
      },
    ],
    [
      'nota sem deckId',
      baseBackup({
        notes: [(({ deckId: _, ...rest }) => rest)(note()) as unknown as Note],
      }),
    ],
    ['decks não é array', { ...baseBackup(), decks: {} }],
    ['tipo de nota inválido', baseBackup({ notes: [{ ...note(), type: 'outro' as 'basico' }] })],
    [
      'tags com não-string',
      baseBackup({ notes: [{ ...note(), tags: [1] as unknown as string[] }] }),
    ],
    [
      'updatedAt não numérico',
      baseBackup({ notes: [{ ...note(), updatedAt: '1' as unknown as number }] }),
    ],
    [
      'deletedAt inválido',
      baseBackup({ notes: [{ ...note(), deletedAt: 'x' as unknown as null }] }),
    ],
    [
      'deck sem nome',
      baseBackup({ decks: [{ id: 'd', userId: 'u', updatedAt: 1, deletedAt: null } as never] }),
    ],
    ['id vazio', baseBackup({ reviewLogs: [log({ id: '' })] })],
    ['studyDay mal formado', baseBackup({ reviewLogs: [log({ studyDay: '5/1/2026' })] })],
    [
      'dayMark sem goalMetAt',
      baseBackup({ dayMarks: [{ id: 'm', userId: 'u', studyDay: '2026-01-05' } as DayMark] }),
    ],
    ['settings não-objeto', { ...baseBackup(), settings: 'x' }],
    [
      'settings com fuso inválido',
      {
        ...baseBackup(),
        settings: {
          userId: 'u',
          timezone: 'Nada/Lugar',
          dayRolloverHour: 4,
          dailyGoal: { target: 20, orClearDue: true },
          targetRetention: 0.9,
          newPerDay: 20,
          fsrsParams: null,
          reminderAt: null,
          updatedAt: 1,
        },
      },
    ],
  ]

  it.each(invalids)('%s lança invalid_backup sem escrever nada (banco vazio)', async (_, data) => {
    const ctx = createTestCtx()
    const err = await importBackup(ctx, data).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect(err).toMatchObject({ code: 'invalid_backup' })
    const t = await tables(ctx)
    for (const rows of Object.values(t)) expect(rows).toEqual([])
  })

  it('valores exatamente nos limites do servidor são aceitos', async () => {
    const ctx = createTestCtx()
    const counts = await importBackup(
      ctx,
      baseBackup({
        decks: [{ id: 'd1', userId: 'u', name: 'x'.repeat(500), updatedAt: 1, deletedAt: null }],
        notes: [
          note({
            front: 'x'.repeat(100_000),
            tags: Array.from({ length: 50 }, (_, i) => `${i}`.padEnd(200, 't')),
          }),
        ],
        reviewLogs: [log({ durationMs: 2_147_483_647 })],
      }),
    )
    expect(counts).toEqual({ decks: 1, notes: 1, reviewLogs: 1, dayMarks: 0 })
  })

  it('backup inválido com registros válidos antes do erro não altera um banco populado', async () => {
    const { ctx } = await seeded()
    const before = await tables(ctx)
    const valid = await exportBackup(ctx)
    const bad = {
      ...valid,
      decks: [
        ...valid.decks,
        { id: 'novo', userId: 'u', name: 'N', updatedAt: 9e12, deletedAt: null },
      ],
      notes: valid.notes.map((n) => ({ ...n, updatedAt: 9e12, front: 'mudou' })),
      reviewLogs: [...valid.reviewLogs, log({ id: 'zz', rating: 9 as 1 })],
    }
    await expect(importBackup(ctx, bad)).rejects.toMatchObject({ code: 'invalid_backup' })
    expect(await tables(ctx)).toEqual(before)
  })

  it('importar o mesmo backup duas vezes: a 2ª devolve zeros e nada muda', async () => {
    const { ctx } = await seeded()
    const b = await exportBackup(ctx)
    const fresh = createTestCtx()
    await importBackup(fresh, b)
    const after1 = await tables(fresh)
    expect(await importBackup(fresh, b)).toEqual({ decks: 0, notes: 0, reviewLogs: 0, dayMarks: 0 })
    expect(await tables(fresh)).toEqual(after1)
    // Reimportar no próprio banco de origem também não muda nada.
    const before = await tables(ctx)
    expect(await importBackup(ctx, b)).toEqual({ decks: 0, notes: 0, reviewLogs: 0, dayMarks: 0 })
    expect(await tables(ctx)).toEqual(before)
  })

  it('reimportar o mesmo backup com as chaves dos objetos em outra ordem é idempotente', async () => {
    const { ctx } = await seeded()
    const b = await exportBackup(ctx)
    const reverseKeys = <T extends object>(o: T): T =>
      Object.fromEntries(Object.entries(o).reverse()) as T
    const shuffled: Backup = {
      ...b,
      decks: b.decks.map(reverseKeys),
      notes: b.notes.map(reverseKeys),
      reviewLogs: b.reviewLogs.map(reverseKeys),
      dayMarks: b.dayMarks.map(reverseKeys),
      settings: b.settings === null ? null : reverseKeys(b.settings),
    }
    expect(JSON.stringify(shuffled.notes)).not.toBe(JSON.stringify(b.notes))
    const before = await tables(ctx)
    expect(await importBackup(ctx, shuffled)).toEqual({
      decks: 0,
      notes: 0,
      reviewLogs: 0,
      dayMarks: 0,
    })
    expect(await tables(ctx)).toEqual(before)

    const fresh = createTestCtx()
    await importBackup(fresh, b)
    expect(await importBackup(fresh, shuffled)).toEqual({
      decks: 0,
      notes: 0,
      reviewLogs: 0,
      dayMarks: 0,
    })
  })

  it('mesmo conteúdo com chaves em outra ordem no banco não conta como alteração', async () => {
    const ctx = createTestCtx()
    const reversed = Object.fromEntries(Object.entries(note()).reverse()) as unknown as Note
    await ctx.db.notes.add(reversed)
    const mark = { id: 'm', userId: LOCAL_USER_ID, studyDay: '2026-01-05', goalMetAt: 1 }
    await ctx.db.dayMarks.add(
      Object.fromEntries(Object.entries(mark).reverse()) as unknown as DayMark,
    )
    expect(await importBackup(ctx, baseBackup({ notes: [note()], dayMarks: [mark] }))).toEqual({
      decks: 0,
      notes: 0,
      reviewLogs: 0,
      dayMarks: 0,
    })
  })

  it('nota mais antiga não sobrescreve; mais nova sobrescreve; tombstone vence', async () => {
    const { ctx, deck } = await seeded()
    const local = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'local',
      back: 'v',
      tags: [],
    })
    const older = { ...local, front: 'velha', updatedAt: local.updatedAt - 1 }
    expect(await importBackup(ctx, baseBackup({ notes: [older] }))).toMatchObject({ notes: 0 })
    expect((await ctx.db.notes.get(local.id))?.front).toBe('local')

    const newer = { ...local, front: 'nova', updatedAt: local.updatedAt + 1 }
    expect(await importBackup(ctx, baseBackup({ notes: [newer] }))).toMatchObject({ notes: 1 })
    expect((await ctx.db.notes.get(local.id))?.front).toBe('nova')

    // Tombstone antigo vence uma edição local mais nova.
    ctx.advance(HOUR)
    await updateNote(ctx, local.id, { front: 'editada' })
    const tomb = { ...local, deletedAt: local.updatedAt, updatedAt: local.updatedAt }
    expect(await importBackup(ctx, baseBackup({ notes: [tomb] }))).toMatchObject({ notes: 1 })
    expect((await ctx.db.notes.get(local.id))?.deletedAt).toBe(local.updatedAt)
    expect((await ctx.db.cardState.get(`${local.id}:0`))?.active).toBe(false)
  })

  it("userId 'outro' vira 'local' (inclusive settings) e tag 'a b' vira 'a-b'", async () => {
    const ctx = createTestCtx()
    await importBackup(
      ctx,
      baseBackup({
        decks: [{ id: 'd1', userId: 'outro', name: 'D', updatedAt: 1, deletedAt: null }],
        notes: [note({ userId: 'outro', tags: ['a b', ' a  b ', 'c'] })],
        reviewLogs: [log({ userId: 'outro' })],
        dayMarks: [{ id: 'm1', userId: 'outro', studyDay: '2026-01-05', goalMetAt: 10 }],
        settings: {
          userId: 'outro',
          timezone: 'UTC',
          dayRolloverHour: 4,
          dailyGoal: { target: 20, orClearDue: true },
          targetRetention: 0.9,
          newPerDay: 20,
          fsrsParams: null,
          reminderAt: null,
          updatedAt: 1,
        },
      }),
    )
    const t = await tables(ctx)
    for (const rows of [t.decks, t.notes, t.reviewLogs, t.dayMarks, t.settings]) {
      expect(rows).toHaveLength(1)
      expect(rows[0]?.userId).toBe(LOCAL_USER_ID)
    }
    expect(t.notes[0]?.tags).toEqual(['a-b', 'c'])
  })

  it('Settings mais nova no backup vence; mais velha não', async () => {
    const ctx = createTestCtx()
    const local = await saveSettings(ctx, { timezone: 'America/Sao_Paulo', newPerDay: 10 })
    await importBackup(
      ctx,
      baseBackup({ settings: { ...local, newPerDay: 99, updatedAt: local.updatedAt - 1 } }),
    )
    expect((await ctx.db.settings.get(LOCAL_USER_ID))?.newPerDay).toBe(10)
    await importBackup(
      ctx,
      baseBackup({ settings: { ...local, newPerDay: 99, updatedAt: local.updatedAt + 1 } }),
    )
    expect((await ctx.db.settings.get(LOCAL_USER_ID))?.newPerDay).toBe(99)
  })

  it('dois DayMarks do mesmo studyDay com ids diferentes ficam ambos; conta 1 dia', async () => {
    const ctx = createTestCtx()
    const localMark: DayMark = {
      id: 'local-m',
      userId: LOCAL_USER_ID,
      studyDay: '2026-01-05',
      goalMetAt: 5,
    }
    await ctx.db.dayMarks.add(localMark)
    const counts = await importBackup(
      ctx,
      baseBackup({
        dayMarks: [{ id: 'backup-m', userId: 'outro', studyDay: '2026-01-05', goalMetAt: 7 }],
      }),
    )
    expect(counts.dayMarks).toBe(1)
    const marks = await ctx.db.dayMarks.toArray()
    expect(marks.map((m) => m.id).sort()).toEqual(['backup-m', 'local-m'])
    expect(metDaysFromMarks(marks).size).toBe(1)
  })

  it('após importar, cardState existe para as notas importadas, com memória dos logs', async () => {
    const ctx = createTestCtx()
    await importBackup(
      ctx,
      baseBackup({
        decks: [{ id: 'd1', userId: 'u', name: 'D', updatedAt: 1, deletedAt: null }],
        notes: [note({ type: 'ida_e_volta' })],
        reviewLogs: [log()],
      }),
    )
    const rows = (await ctx.db.cardState.toArray()).sort((a, b) => a.id.localeCompare(b.id))
    expect(rows.map((r) => r.id)).toEqual(['n1:0', 'n1:1'])
    expect(rows.every((r) => r.active)).toBe(true)
    expect(rows[0]?.memory.reps).toBe(1)
    expect(rows[1]?.isNew).toBe(true)
  })

  it('campos desconhecidos nos registros não são gravados; meta não é importada', async () => {
    const ctx = createTestCtx()
    await importBackup(ctx, {
      ...baseBackup({ notes: [{ ...note(), extra: 1 } as Note] }),
      meta: [{ key: 'k', value: 1 }],
      cardState: [{ id: 'x' }],
    })
    expect(await ctx.db.notes.get('n1')).toEqual(note())
    expect((await ctx.db.meta.toArray()).filter((m) => m.key !== 'fsrsParamsKey')).toEqual([])
  })

  it('DataError lançado dentro da transação do import preserva classe e code', async () => {
    const ctx = createTestCtx()
    const { db } = ctx
    const err = await db
      .transaction(
        'rw',
        [db.decks, db.notes, db.reviewLogs, db.dayMarks, db.settings, db.cardState],
        async () => {
          await db.decks.put({ id: 'd', userId: 'u', name: 'D', updatedAt: 1, deletedAt: null })
          throw new DataError('invalid_backup', 'falhou')
        },
      )
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect(err).toMatchObject({ code: 'invalid_backup' })
    expect(await db.decks.count()).toBe(0)
  })
})
