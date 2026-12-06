import { describe, expect, it } from 'vitest'
import { exportBackup, importBackup } from './backup'
import { rebuildCardState } from './cards'
import { applyCsvImport, exportCsv, planCsvImport } from './csv-import'
import { createDeck, listDecks } from './decks'
import { createNote } from './notes'
import { getQueue } from './queue'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { getTodaySummary } from './summary'
import { createTestCtx } from './test-utils'

const TZ = 'America/Sao_Paulo'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
// 2026-01-05 09:00 em São Paulo (UTC−3, sem horário de verão).
const START = Date.UTC(2026, 0, 5, 12, 0, 0)

type TestCtx = ReturnType<typeof createTestCtx>

const byId = <T extends { id: string }>(xs: T[]): T[] =>
  [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

async function userTables(ctx: TestCtx) {
  const { db } = ctx
  return {
    decks: byId(await db.decks.toArray()),
    notes: byId(await db.notes.toArray()),
    reviewLogs: byId(await db.reviewLogs.toArray()),
    dayMarks: byId(await db.dayMarks.toArray()),
    settings: await db.settings.toArray(),
    cardState: byId(await db.cardState.toArray()),
  }
}

describe('estudo sem cabeça de ponta a ponta', () => {
  it('fila com orçamento, meta do dia, vencidos no dia seguinte, backup e CSV', async () => {
    const ctx = createTestCtx(START)
    await saveSettings(ctx, {
      timezone: TZ,
      dayRolloverHour: 4,
      newPerDay: 3,
      dailyGoal: { target: 4, orClearDue: false },
    })

    // 1. Baralho com 3 notas (5 cartões); a fila respeita o orçamento de 3 novos.
    const deck = await createDeck(ctx, 'Biologia')
    const basic = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'Mitocôndria',
      back: 'Produz ATP',
      tags: ['celula'],
    })
    ctx.advance(1)
    const both = await createNote(ctx, {
      deckId: deck.id,
      type: 'ida_e_volta',
      front: 'cell',
      back: 'célula',
      tags: ['ingles'],
    })
    ctx.advance(1)
    const cloze = await createNote(ctx, {
      deckId: deck.id,
      type: 'lacuna',
      front: 'O {{c1::núcleo}} guarda o {{c2::DNA}}',
      back: '',
      tags: [],
    })
    ctx.advance(1)
    expect(await ctx.db.cardState.count()).toBe(5)

    const first = await getQueue(ctx)
    // Os novos vêm em ordem aleatória: o orçamento (3) pega 3 dos 5 cartões novos.
    expect(first).toHaveLength(3)
    expect(new Set(first.map((q) => q.cardId)).size).toBe(3)
    expect(first.every((q) => q.isNew)).toBe(true)

    // 2. Três revisões com notas diferentes; a 4ª (20 min depois) grava o único DayMark do dia.
    const [againId, hardId, goodId] = first.map((q) => q.cardId) as [string, string, string]
    expect((await reviewCard(ctx, againId, 1, 3000)).dayMark).toBeNull()
    ctx.advance(MINUTE)
    expect((await reviewCard(ctx, hardId, 2, 3000)).dayMark).toBeNull()
    ctx.advance(MINUTE)
    expect((await reviewCard(ctx, goodId, 3, 3000)).dayMark).toBeNull()

    const afterThree = await getTodaySummary(ctx)
    expect(afterThree.reviewedToday).toBe(3)
    expect(afterThree.goalMet).toBe(false)
    // Orçamento esgotado: nenhum novo entra hoje, mesmo com 2 novos ainda no baralho.
    expect((await getQueue(ctx)).some((q) => q.isNew)).toBe(false)

    ctx.advance(20 * MINUTE)
    const fourth = await reviewCard(ctx, hardId, 3, 3000)
    expect(fourth.dayMark).toMatchObject({ studyDay: '2026-01-05', goalMetAt: ctx.now() })
    expect((await getTodaySummary(ctx)).goalMet).toBe(true)

    ctx.advance(MINUTE)
    expect((await reviewCard(ctx, goodId, 3, 3000)).dayMark).toBeNull()
    expect(await ctx.db.dayMarks.count()).toBe(1)

    // 3. No dia de estudo seguinte, o cartão com nota 1 volta vencido antes dos novos,
    //    e os novos restantes (lacunas) só entram agora.
    ctx.advance(DAY)
    const next = await getQueue(ctx)
    const rawFirstNew = next.findIndex((q) => q.isNew)
    const firstNew = rawFirstNew === -1 ? next.length : rawFirstNew
    const dueIds = next.slice(0, firstNew).map((q) => q.cardId)
    const dueNotes = new Set(next.slice(0, firstNew).map((q) => q.noteId))
    const expectedNew = [both.id, cloze.id].filter((id) => !dueNotes.has(id)).length
    expect(dueIds.length).toBeGreaterThan(0)
    expect(dueIds).toContain(againId)
    // Irmãos novos cuja nota já tem cartão vencido hoje ficam enterrados (sibling burying).
    expect(next.slice(firstNew)).toHaveLength(expectedNew)
    expect(next.slice(firstNew).every((q) => q.isNew && !dueNotes.has(q.noteId))).toBe(true)
    expect(new Set(next.map((q) => q.noteId)).size).toBe(next.length)
    expect((await getTodaySummary(ctx)).reviewedToday).toBe(0)

    // 4. Backup → banco novo → importação → reconstrução: cardState idêntico; reimportar não muda nada.
    const backup = JSON.parse(JSON.stringify(await exportBackup(ctx))) as unknown
    const restored = createTestCtx(ctx.now())
    await importBackup(restored, backup)
    await rebuildCardState(restored)
    const original = await userTables(ctx)
    const copy = await userTables(restored)
    expect(copy.cardState).toEqual(original.cardState)
    expect(copy).toEqual(original)

    const again = await importBackup(restored, backup)
    expect(again).toEqual({ decks: 0, notes: 0, reviewLogs: 0, dayMarks: 0 })
    expect(await userTables(restored)).toEqual(copy)

    // 5. CSV → banco novo → plano + aplicação: as 3 notas voltam com os mesmos campos.
    const csv = await exportCsv(ctx)
    const fresh = createTestCtx(ctx.now())
    const plan = await planCsvImport(fresh, csv, {
      defaultDeckName: 'Padrão',
      duplicates: 'skip',
    })
    expect(plan.errors).toEqual([])
    expect(await applyCsvImport(fresh, plan)).toMatchObject({ created: 3, decksCreated: 1 })

    const decks = await listDecks(fresh)
    expect(decks.map((d) => d.name)).toEqual(['Biologia'])
    const fields = (ns: { front: string; back: string; type: string; tags: string[] }[]) =>
      ns
        .map(({ front, back, type, tags }) => ({ front, back, type, tags }))
        .sort((a, b) => a.front.localeCompare(b.front))
    expect(fields(await fresh.db.notes.toArray())).toEqual(fields([basic, both, cloze]))
    expect(await fresh.db.cardState.count()).toBe(5)
  })
})
