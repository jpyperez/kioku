import { createDeck, createNote, deleteNote, saveSettings } from '@kioku/data'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setCtxForTests } from '../../data/app-data'
import { makeTestCtx } from '../../test-utils'
import { useReviewSession } from './use-review-session'

async function seed(count: number, deckName = 'Inglês') {
  const ctx = makeTestCtx()
  setCtxForTests(ctx)
  const deck = await createDeck(ctx, deckName)
  const notes = []
  for (let i = 0; i < count; i++) {
    notes.push(
      await createNote(ctx, {
        deckId: deck.id,
        type: 'basico',
        front: `f${i}`,
        back: `b${i}`,
        tags: [],
      }),
    )
    ctx.advance(1000)
  }
  return { ctx, deck, notes }
}

// Os cartões novos vêm em ordem aleatória; 0.999 mantém a ordem de criação nos testes.
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
})
afterEach(() => vi.restoreAllMocks())

describe('useReviewSession', () => {
  it('sem cartões → empty', async () => {
    const { ctx } = await seed(0)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))
  })

  it('percorre loading → asking → answered → asking → done, gravando cada nota', async () => {
    const { ctx } = await seed(2)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    expect(result.current.state.status).toBe('loading')
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    let s = result.current.state
    if (s.status !== 'asking') throw new Error('esperava asking')
    expect([s.index, s.total, s.card.front]).toEqual([0, 2, 'f0'])

    ctx.advance(4000)
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    s = result.current.state
    if (s.status !== 'answered') throw new Error('esperava answered')
    for (const r of [1, 2, 3, 4] as const) expect(s.intervals[r].label).not.toBe('')

    ctx.advance(1000)
    await act(async () => result.current.rate(4))
    expect(await ctx.db.reviewLogs.count()).toBe(1)
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    s = result.current.state
    if (s.status !== 'asking') throw new Error('esperava asking')
    expect([s.index, s.card.front]).toEqual([1, 'f1'])

    ctx.advance(2000)
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    ctx.advance(3000)
    await act(async () => result.current.rate(4))
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    const done = result.current.state
    if (done.status !== 'done') throw new Error('esperava done')
    expect(done.summary.reviewed).toBe(2)
    expect(done.summary.totalMs).toBe(5000 + 5000)
    const logs = await ctx.db.reviewLogs.toArray()
    expect(logs.map((l) => l.durationMs).sort()).toEqual([5000, 5000])
  })

  it('rate antes de reveal não faz nada', async () => {
    const { ctx } = await seed(1)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    await act(async () => result.current.rate(3))
    expect(result.current.state.status).toBe('asking')
    expect(await ctx.db.reviewLogs.count()).toBe(0)
  })

  it('nota apagada durante a sessão: o cartão é pulado e as revisões já gravadas ficam', async () => {
    const { ctx, notes } = await seed(2)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    await deleteNote(ctx, notes[1]?.id as string)
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    await act(async () => result.current.rate(4))
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    const done = result.current.state
    if (done.status !== 'done') throw new Error('esperava done')
    expect(done.summary.reviewed).toBe(1)
    expect(await ctx.db.reviewLogs.count()).toBe(1)
  })

  it('apagar a nota do cartão atual entre revelar e dar a nota pula sem erro', async () => {
    const { ctx, notes } = await seed(2)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    await deleteNote(ctx, notes[0]?.id as string)
    await act(async () => result.current.rate(3))
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ status: 'asking', card: { front: 'f1' } }),
    )
    expect(await ctx.db.reviewLogs.count()).toBe(0)
  })

  it('goalMetNow fica verdadeiro quando alguma revisão grava a marca do dia', async () => {
    const { ctx } = await seed(1)
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    await act(async () => result.current.rate(4))
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    const done = result.current.state
    if (done.status !== 'done') throw new Error('esperava done')
    expect(done.summary.goalMetNow).toBe(true)
  })

  it('cartão que fica em aprendizado volta na mesma sessão, depois dos que faltam', async () => {
    const { ctx } = await seed(2)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    const answer = async (rating: 1 | 2 | 3 | 4) => {
      await act(async () => result.current.reveal())
      await waitFor(() => expect(result.current.state.status).toBe('answered'))
      await act(async () => result.current.rate(rating))
    }
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f0' } }))
    await answer(1) // Errei: volta em ~1 min
    await waitFor(() =>
      expect(result.current.state).toMatchObject({
        status: 'asking',
        index: 1,
        total: 3,
        card: { front: 'f1' },
      }),
    )
    await answer(4) // Fácil: sai do aprendizado
    // Só resta o f0, que ainda não venceu: aparece mesmo assim, em vez de encerrar a sessão.
    await waitFor(() =>
      expect(result.current.state).toMatchObject({
        status: 'asking',
        index: 2,
        total: 3,
        card: { front: 'f0' },
      }),
    )
    await answer(4)
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    const done = result.current.state
    if (done.status !== 'done') throw new Error('esperava done')
    expect(done.summary.reviewed).toBe(3)
  })

  it('cartão em aprendizado que já venceu passa à frente dos que faltam', async () => {
    const { ctx } = await seed(3)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    const answer = async (rating: 1 | 2 | 3 | 4) => {
      await act(async () => result.current.reveal())
      await waitFor(() => expect(result.current.state.status).toBe('answered'))
      await act(async () => result.current.rate(rating))
    }
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f0' } }))
    await answer(1)
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f1' } }))
    ctx.advance(2 * 60_000)
    await answer(4)
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f0' } }))
    await answer(4)
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f2' } }))
  })

  it('não repete em seguida o cartão que acabou de sair quando há outro em aprendizado', async () => {
    const { ctx } = await seed(2)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    const answer = async (rating: 1 | 2 | 3 | 4) => {
      await act(async () => result.current.reveal())
      await waitFor(() => expect(result.current.state.status).toBe('answered'))
      await act(async () => result.current.rate(rating))
    }
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f0' } }))
    await answer(2) // Difícil: volta em 2 min
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f1' } }))
    await answer(1) // Errei: volta em 1 min, antes do f0, mas acabou de sair da tela
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f0' } }))
    await answer(4)
    // Só resta o f1, que agora pode voltar.
    await waitFor(() => expect(result.current.state).toMatchObject({ card: { front: 'f1' } }))
  })

  it('Bom num cartão novo não volta na sessão', async () => {
    const { ctx } = await seed(1)
    const { result } = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    await act(async () => result.current.reveal())
    await waitFor(() => expect(result.current.state.status).toBe('answered'))
    await act(async () => result.current.rate(3))
    await waitFor(() => expect(result.current.state.status).toBe('done'))
  })

  it('deckId filtra a fila', async () => {
    const { ctx, deck } = await seed(1, 'A')
    const other = await createDeck(ctx, 'B')
    await createNote(ctx, { deckId: other.id, type: 'basico', front: 'x', back: 'y', tags: [] })
    const { result } = renderHook(() => useReviewSession(deck.id, () => ctx.now()))
    await waitFor(() => expect(result.current.state.status).toBe('asking'))
    expect(result.current.state).toMatchObject({ total: 1, card: { front: 'f0' } })
  })
})

describe('useReviewSession · resposta anterior da rodada', () => {
  async function ratedFirst(rating: 1 | 2 | 3 | 4) {
    const { ctx } = await seed(2)
    const hook = renderHook(() => useReviewSession(undefined, () => ctx.now()))
    await waitFor(() => expect(hook.result.current.state.status).toBe('asking'))
    const first = hook.result.current.state
    await act(async () => hook.result.current.reveal())
    await waitFor(() => expect(hook.result.current.state.status).toBe('answered'))
    await act(async () => hook.result.current.rate(rating))
    await waitFor(() => {
      const s = hook.result.current.state
      expect(s.status === 'asking' && s.index === 1).toBe(true)
    })
    return { first, second: hook.result.current.state, hook }
  }

  it('o primeiro cartão não tem resposta anterior; o segundo traz a nota dada ao primeiro', async () => {
    const { first, second } = await ratedFirst(1)
    if (first.status !== 'asking' || second.status !== 'asking') throw new Error('esperava asking')
    expect(first.card.previousRating).toBeUndefined()
    expect(second.card.previousRating).toBe(1)
  })

  it('a nota anterior segue a última resposta, não o histórico da nota', async () => {
    const { second } = await ratedFirst(4)
    if (second.status !== 'asking') throw new Error('esperava asking')
    expect(second.card.previousRating).toBe(4)
  })

  it('mantém a nota anterior depois de revelar a resposta do segundo cartão', async () => {
    const { hook } = await ratedFirst(2)
    await act(async () => hook.result.current.reveal())
    await waitFor(() => expect(hook.result.current.state.status).toBe('answered'))
    const s = hook.result.current.state
    if (s.status !== 'answered') throw new Error('esperava answered')
    expect(s.card.previousRating).toBe(2)
  })
})
