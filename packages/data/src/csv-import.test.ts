import type { NoteType } from '@kioku/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyCsvImport, type CsvImportOptions, exportCsv, planCsvImport } from './csv-import'
import type { Ctx } from './ctx'
import { createDeck, deleteDeck, listDecks } from './decks'
import { DataError } from './errors'
import { createNote, deleteNote, getNote } from './notes'
import { reviewCard } from './review'
import { createTestCtx } from './test-utils'

const SPEC_CSV = [
  'frente;verso;tipo;baralho;etiquetas',
  'Qual organela produz ATP?;Mitocôndria;basico;Biologia;celula energia',
  'A {{c1::mitocôndria}} produz {{c2::ATP}};;lacuna;Biologia;celula',
  '犬;cachorro;ida_e_volta;Japonês N4;',
].join('\n')

const opts = (over: Partial<CsvImportOptions> = {}): CsvImportOptions => ({
  defaultDeckName: 'Geral',
  duplicates: 'skip',
  ...over,
})

async function liveNotes(ctx: Ctx) {
  return (await ctx.db.notes.toArray()).filter((n) => n.deletedAt === null)
}

async function deckNameOf(ctx: Ctx, deckId: string) {
  return (await ctx.db.decks.get(deckId))?.name
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('planCsvImport + applyCsvImport', () => {
  it('linhas acima dos limites do servidor viram erros do plano e não são importadas', async () => {
    const ctx = createTestCtx()
    const csv = [
      'frente;verso;baralho;etiquetas',
      `${'x'.repeat(100_001)};v;;`,
      `ok;v;${'d'.repeat(501)};`,
      `ok2;v;;${Array.from({ length: 51 }, (_, i) => `t${i}`).join(' ')}`,
      'a\u0000b;v;;',
      'boa;v;;',
    ].join('\n')
    const plan = await planCsvImport(ctx, csv, opts())
    expect(plan.errors.map((e) => e.line)).toEqual([2, 3, 4, 5])
    expect(plan.items.map((i) => i.row.front)).toEqual(['boa'])
    expect(plan.decksToCreate).toEqual(['Geral'])
    const r = await applyCsvImport(ctx, plan)
    expect(r.created).toBe(1)
    expect((await liveNotes(ctx)).map((n) => n.front)).toEqual(['boa'])
  })

  it('importa o CSV do §6.1 da spec criando notas e baralhos', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, SPEC_CSV, opts())
    expect(plan.items.map((i) => i.action)).toEqual(['create', 'create', 'create'])
    expect(plan.decksToCreate).toEqual(['Biologia', 'Japonês N4'])
    expect(plan.errors).toEqual([])
    expect(await ctx.db.decks.count()).toBe(0)
    expect(await ctx.db.notes.count()).toBe(0)

    const res = await applyCsvImport(ctx, plan)
    expect(res).toEqual({ created: 3, updated: 0, skipped: 0, decksCreated: 2 })
    expect((await listDecks(ctx)).map((d) => d.name)).toEqual(['Biologia', 'Japonês N4'])
    const notes = await liveNotes(ctx)
    expect(notes.map((n) => n.type).sort()).toEqual(['basico', 'ida_e_volta', 'lacuna'])
    const basico = notes.find((n) => n.type === 'basico')
    expect(basico).toMatchObject({ back: 'Mitocôndria', tags: ['celula', 'energia'] })
    expect(await deckNameOf(ctx, basico?.deckId ?? '')).toBe('Biologia')
    const lacuna = notes.find((n) => n.type === 'lacuna')
    expect(
      await ctx.db.cardState
        .where('noteId')
        .equals(lacuna?.id ?? '')
        .count(),
    ).toBe(2)
    const jp = notes.find((n) => n.type === 'ida_e_volta')
    expect(await deckNameOf(ctx, jp?.deckId ?? '')).toBe('Japonês N4')
    expect(
      await ctx.db.cardState
        .where('noteId')
        .equals(jp?.id ?? '')
        .count(),
    ).toBe(2)
  })

  it('linha sem baralho vai para o baralho padrão, criado se preciso', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, 'frente;verso\nsol;sun\n', opts())
    expect(plan.items[0]).toMatchObject({ deckName: 'Geral', action: 'create' })
    expect(plan.decksToCreate).toEqual(['Geral'])
    await applyCsvImport(ctx, plan)
    const [note] = await liveNotes(ctx)
    expect(await deckNameOf(ctx, note?.deckId ?? '')).toBe('Geral')
  })

  it('(Foco 5) casa baralho existente sem diferenciar caixa', async () => {
    const ctx = createTestCtx()
    const bio = await createDeck(ctx, 'Biologia')
    const plan = await planCsvImport(ctx, 'frente;baralho\ncélula;biologia\n', opts())
    expect(plan.decksToCreate).toEqual([])
    expect(plan.items[0]?.deckName).toBe('Biologia')
    const res = await applyCsvImport(ctx, plan)
    expect(res.decksCreated).toBe(0)
    expect(await ctx.db.decks.count()).toBe(1)
    const [note] = await liveNotes(ctx)
    expect(note?.deckId).toBe(bio.id)
  })

  it('baralhos novos mantêm a grafia da primeira ocorrência', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, 'frente;baralho\na;Química\nb;QUÍMICA\n', opts())
    expect(plan.decksToCreate).toEqual(['Química'])
    expect(plan.items.map((i) => i.deckName)).toEqual(['Química', 'Química'])
    await applyCsvImport(ctx, plan)
    expect((await listDecks(ctx)).map((d) => d.name)).toEqual(['Química'])
    const notes = await liveNotes(ctx)
    expect(new Set(notes.map((n) => n.deckId)).size).toBe(1)
  })

  it('planCsvImport não escreve nada', async () => {
    const ctx = createTestCtx()
    await planCsvImport(ctx, SPEC_CSV, opts())
    expect(await ctx.db.decks.count()).toBe(0)
    expect(await ctx.db.notes.count()).toBe(0)
    expect(await ctx.db.cardState.count()).toBe(0)
  })

  describe('duplicata de nota existente', () => {
    async function setupExisting() {
      const ctx = createTestCtx()
      const deck = await createDeck(ctx, 'Bio')
      const note = await createNote(ctx, {
        deckId: deck.id,
        type: 'basico',
        front: 'Célula',
        back: 'velho',
        tags: ['a'],
      })
      await reviewCard(ctx, `${note.id}:0`, 3, 1000)
      const csv = 'frente;verso;tipo;baralho;etiquetas\n  célula ;novo;ida_e_volta;bio;b c\n'
      return { ctx, deck, note, csv }
    }

    it('skip: pula e nada muda', async () => {
      const { ctx, note, csv } = await setupExisting()
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'skip' }))
      expect(plan.items[0]).toMatchObject({
        action: 'skip',
        reason: 'existing',
        existingNoteId: note.id,
      })
      const res = await applyCsvImport(ctx, plan)
      expect(res).toEqual({ created: 0, updated: 0, skipped: 1, decksCreated: 0 })
      expect(await getNote(ctx, note.id)).toEqual(note)
      expect(await ctx.db.notes.count()).toBe(1)
    })

    it('update: mesma nota, back/tipo/etiquetas novos, logs intactos, cartões reconciliados', async () => {
      const { ctx, note, csv } = await setupExisting()
      const logsBefore = await ctx.db.reviewLogs.toArray()
      ctx.advance(1000)
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'update' }))
      expect(plan.items[0]).toMatchObject({ action: 'update', existingNoteId: note.id })
      const res = await applyCsvImport(ctx, plan)
      expect(res).toEqual({ created: 0, updated: 1, skipped: 0, decksCreated: 0 })
      expect(await ctx.db.notes.count()).toBe(1)
      const updated = await getNote(ctx, note.id)
      expect(updated).toMatchObject({
        id: note.id,
        front: 'Célula',
        back: 'novo',
        type: 'ida_e_volta',
        tags: ['b', 'c'],
        createdAt: note.createdAt,
        updatedAt: ctx.now(),
      })
      expect(await ctx.db.reviewLogs.toArray()).toEqual(logsBefore)
      const rows = await ctx.db.cardState.where('noteId').equals(note.id).toArray()
      expect(rows.map((r) => r.id).sort()).toEqual([`${note.id}:0`, `${note.id}:1`])
      expect(rows.find((r) => r.ordinal === 0)?.memory.reps).toBe(1)
    })

    it('update: CSV só com frente;verso mantém tipo, etiquetas e cartões; só o verso muda', async () => {
      const ctx = createTestCtx()
      const deck = await createDeck(ctx, 'Bio')
      const note = await createNote(ctx, {
        deckId: deck.id,
        type: 'ida_e_volta',
        front: 'Célula',
        back: 'velho',
        tags: ['a', 'b'],
      })
      const plan = await planCsvImport(
        ctx,
        'frente;verso\nCélula;novo\n',
        opts({ defaultDeckName: 'Bio', duplicates: 'update' }),
      )
      await applyCsvImport(ctx, plan)
      expect(await getNote(ctx, note.id)).toMatchObject({
        back: 'novo',
        type: 'ida_e_volta',
        tags: ['a', 'b'],
      })
      const rows = await ctx.db.cardState.where('noteId').equals(note.id).toArray()
      expect(rows.filter((r) => r.active)).toHaveLength(2)
    })

    it('create: cria outra nota mesmo assim', async () => {
      const { ctx, csv } = await setupExisting()
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'create' }))
      expect(plan.items[0]).toMatchObject({ action: 'create', reason: 'existing' })
      const res = await applyCsvImport(ctx, plan)
      expect(res.created).toBe(1)
      expect(await liveNotes(ctx)).toHaveLength(2)
    })

    it('duplicata é por baralho: mesma frente em outro baralho não é duplicata', async () => {
      const { ctx } = await setupExisting()
      const plan = await planCsvImport(ctx, 'frente;baralho\nCélula;Outro\n', opts())
      expect(plan.items[0]).toMatchObject({ action: 'create' })
      expect(plan.items[0]?.reason).toBeUndefined()
    })

    it('notas apagadas não contam como duplicata', async () => {
      const { ctx, note, csv } = await setupExisting()
      await deleteNote(ctx, note.id)
      const plan = await planCsvImport(ctx, csv, opts())
      expect(plan.items[0]).toMatchObject({ action: 'create' })
    })
  })

  describe('duplicata dentro do arquivo', () => {
    const csv = 'frente;verso\nsol;1\nSOL ;2\n'

    it('skip: a 2ª ocorrência é ignorada', async () => {
      const ctx = createTestCtx()
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'skip' }))
      expect(plan.items.map((i) => [i.action, i.reason])).toEqual([
        ['create', undefined],
        ['skip', 'in-file'],
      ])
      const res = await applyCsvImport(ctx, plan)
      expect(res).toEqual({ created: 1, updated: 0, skipped: 1, decksCreated: 1 })
      expect((await liveNotes(ctx)).map((n) => n.back)).toEqual(['1'])
    })

    it('update: a 2ª ocorrência também é ignorada', async () => {
      const ctx = createTestCtx()
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'update' }))
      expect(plan.items.map((i) => i.action)).toEqual(['create', 'skip'])
    })

    it('create: as duas entram', async () => {
      const ctx = createTestCtx()
      const plan = await planCsvImport(ctx, csv, opts({ duplicates: 'create' }))
      expect(plan.items.map((i) => i.action)).toEqual(['create', 'create'])
      await applyCsvImport(ctx, plan)
      expect(await liveNotes(ctx)).toHaveLength(2)
    })
  })

  it('linhas inválidas vão para plan.errors e as válidas importam', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, 'frente;verso\nok;1\n;sem frente\nok2;2\n', opts())
    expect(plan.errors).toEqual([{ line: 3, message: 'Frente vazia' }])
    expect(plan.items.map((i) => i.line)).toEqual([2, 4])
    const res = await applyCsvImport(ctx, plan)
    expect(res.created).toBe(2)
    expect((await liveNotes(ctx)).map((n) => n.front).sort()).toEqual(['ok', 'ok2'])
  })

  it('aceita bytes em cp1252', async () => {
    const ctx = createTestCtx()
    const bytes = Uint8Array.from([
      ...Array.from('frente;verso\r\na', (c) => c.charCodeAt(0)),
      0xe7, // ç
      0xe3, // ã
      ...Array.from('o;x', (c) => c.charCodeAt(0)),
    ])
    const plan = await planCsvImport(ctx, bytes, opts())
    expect(plan.items[0]?.row.front).toBe('ação')
    await applyCsvImport(ctx, plan)
    expect((await liveNotes(ctx))[0]?.front).toBe('ação')
  })

  it('baralho padrão em branco é rejeitado quando alguma linha precisa dele', async () => {
    const ctx = createTestCtx()
    const err = await planCsvImport(ctx, 'frente\na\n', opts({ defaultDeckName: '  ' })).catch(
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(DataError)
    expect(err).toMatchObject({ code: 'invalid_name' })
  })

  it('atomicidade: falha no meio desfaz notas e baralhos novos', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, SPEC_CSV, opts())
    const original = ctx.db.notes.add.bind(ctx.db.notes)
    let calls = 0
    vi.spyOn(ctx.db.notes, 'add').mockImplementation((...args) => {
      calls += 1
      if (calls === 2) return Promise.reject(new Error('falha simulada')) as never
      return original(...args)
    })
    await expect(applyCsvImport(ctx, plan)).rejects.toThrow('falha simulada')
    expect(calls).toBe(2)
    expect(await ctx.db.notes.count()).toBe(0)
    expect(await ctx.db.decks.count()).toBe(0)
    expect(await ctx.db.cardState.count()).toBe(0)
  })

  it('DataError de createNote dentro da transação mantém classe e code', async () => {
    const ctx = createTestCtx()
    const plan = await planCsvImport(ctx, 'frente;baralho\nok;Novo\nb;Novo\n', opts())
    const bad = plan.items[1]
    if (!bad) throw new Error('plano sem 2º item')
    bad.row = { ...bad.row, front: '   ' }
    const err = await applyCsvImport(ctx, plan).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect(err).toMatchObject({ code: 'invalid_note' })
    expect(await ctx.db.notes.count()).toBe(0)
    expect(await ctx.db.decks.count()).toBe(0)
  })

  it('baralho apagado não é reaproveitado: um novo é criado', async () => {
    const ctx = createTestCtx()
    const old = await createDeck(ctx, 'Bio')
    await deleteDeck(ctx, old.id)
    const plan = await planCsvImport(ctx, 'frente;baralho\na;Bio\n', opts())
    expect(plan.decksToCreate).toEqual(['Bio'])
    await applyCsvImport(ctx, plan)
    const [note] = await liveNotes(ctx)
    expect(note?.deckId).not.toBe(old.id)
  })
})

describe('exportCsv', () => {
  async function seed() {
    const ctx = createTestCtx()
    const bio = await createDeck(ctx, 'Biologia')
    const jp = await createDeck(ctx, 'Japonês; N4')
    const mk = (deckId: string, type: NoteType, front: string, back: string, tags: string[]) =>
      createNote(ctx, { deckId, type, front, back, tags })
    await mk(bio.id, 'basico', 'Qual organela produz ATP?', 'Mitocôndria', ['celula', 'energia'])
    await mk(bio.id, 'lacuna', 'A {{c1::mitocôndria}} produz {{c2::ATP}}', '', ['celula'])
    await mk(jp.id, 'ida_e_volta', '犬', 'cachorro', [])
    await mk(jp.id, 'basico', '=1+1', "'=1+1", ['fórmula'])
    await mk(jp.id, 'basico', "'=1+1", 'linha 1\nlinha 2; "aspas"', [])
    const gone = await mk(bio.id, 'basico', 'apagada', 'x', [])
    await deleteNote(ctx, gone.id)
    return { ctx, bio, jp }
  }

  const shape = async (ctx: Ctx) =>
    Promise.all(
      (await liveNotes(ctx)).map(async (n) => ({
        deck: await deckNameOf(ctx, n.deckId),
        front: n.front,
        back: n.back,
        type: n.type,
        tags: n.tags,
      })),
    ).then((xs) => xs.sort((a, b) => (a.front < b.front ? -1 : a.front > b.front ? 1 : 0)))

  it('round-trip: exportar e importar num banco novo preserva o conteúdo', async () => {
    const { ctx } = await seed()
    const csv = await exportCsv(ctx)
    expect(csv).not.toContain('apagada')

    const fresh = createTestCtx()
    const plan = await planCsvImport(fresh, csv, opts())
    expect(plan.errors).toEqual([])
    const res = await applyCsvImport(fresh, plan)
    expect(res).toEqual({ created: 5, updated: 0, skipped: 0, decksCreated: 2 })
    expect(await shape(fresh)).toEqual(await shape(ctx))
    const oldIds = new Set((await liveNotes(ctx)).map((n) => n.id))
    for (const n of await liveNotes(fresh)) expect(oldIds.has(n.id)).toBe(false)
    const formula = (await liveNotes(fresh)).find((n) => n.front === '=1+1')
    expect(formula?.back).toBe("'=1+1")
  })

  it('filtra por deckId', async () => {
    const { ctx, jp } = await seed()
    const csv = await exportCsv(ctx, { deckId: jp.id })
    const fresh = createTestCtx()
    await applyCsvImport(fresh, await planCsvImport(fresh, csv, opts()))
    const s = await shape(fresh)
    expect(s.map((x) => x.deck)).toEqual(['Japonês; N4', 'Japonês; N4', 'Japonês; N4'])
  })

  it('deixa de fora notas apagadas e baralhos apagados', async () => {
    const { ctx, bio } = await seed()
    await deleteDeck(ctx, bio.id)
    const csv = await exportCsv(ctx)
    expect(csv).not.toContain('Biologia')
    expect(csv).not.toContain('organela')
    expect(csv.split('\r\n')[0]).toBe('frente;verso;tipo;baralho;etiquetas')
  })
})
