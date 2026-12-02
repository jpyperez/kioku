import { addDays, type StudyDay } from '@kioku/core'
import {
  createDeck,
  createNote,
  LOCAL_USER_ID,
  reorderDecks,
  reviewCard,
  saveSettings,
} from '@kioku/data'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

async function addNote(ctx: ReturnType<typeof makeTestCtx>, deckId: string, n: number) {
  for (let i = 0; i < n; i++) {
    await createNote(ctx, { deckId, type: 'basico', front: `q${i}`, back: 'a', tags: [] })
    ctx.advance(1000)
  }
}

describe('TodayPage', () => {
  it('sem baralhos: estado vazio com Criar baralho', async () => {
    renderApp('/')
    expect(await screen.findByText(t.today.empty)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.decks.create })).toHaveAttribute(
      'href',
      '/baralhos?novo=true',
    )
  })

  it('um cartão por baralho com contagens e link; baralho sem nada tem Estudar desabilitado', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Inglês')
    await createDeck(ctx, 'Vazio')
    await addNote(ctx, a.id, 2)
    renderApp('/', ctx)
    const ingles = (await screen.findByRole('heading', { name: 'Inglês', level: 2 })).closest(
      'li',
    ) as HTMLElement
    expect(ingles).toHaveTextContent(t.today.deckCounts(0, 2))
    expect(ingles).toHaveTextContent(t.today.learnedOf(0, 2))
    expect(within(ingles).getByRole('link', { name: t.decks.study })).toHaveAttribute(
      'href',
      `/revisao?deck=${a.id}`,
    )
    const vazio = screen
      .getByRole('heading', { name: 'Vazio', level: 2 })
      .closest('li') as HTMLElement
    expect(within(vazio).getByRole('button', { name: t.decks.study })).toBeDisabled()
    expect(vazio).toHaveTextContent(t.today.nothingToStudy)
    expect(vazio).not.toHaveTextContent('Aprendidos')
    expect(screen.getByRole('link', { name: t.today.studyAll })).toHaveAttribute('href', '/revisao')
  })

  it('mostra os baralhos na ordem escolhida pelo usuário, sem alças fora do modo de edição', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Alfa')
    const b = await createDeck(ctx, 'Beta')
    const c = await createDeck(ctx, 'Gama')
    await reorderDecks(ctx, [c.id, a.id, b.id])
    renderApp('/', ctx)
    await screen.findByRole('heading', { name: 'Gama', level: 2 })
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(names).toEqual(['Gama', 'Alfa', 'Beta'])
    expect(screen.queryByRole('button', { name: /^Reordenar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(`^${t.decks.rename}`) })).toBeNull()
  })

  it('Editar mostra alça, Renomear e Apagar em cada baralho e esconde o Estudar; Concluir volta', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Alfa')
    await addNote(ctx, a.id, 1)
    renderApp('/', ctx)
    await user.click(await screen.findByRole('button', { name: t.today.edit }))
    expect(screen.getByRole('button', { name: t.sortable.handle('Alfa') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${t.decks.rename}: Alfa` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${t.decks.delete}: Alfa` })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: t.decks.study })).toBeNull()
    await user.click(screen.getByRole('button', { name: t.today.editDone }))
    expect(screen.queryByRole('button', { name: t.sortable.handle('Alfa') })).toBeNull()
    expect(screen.getByRole('link', { name: t.decks.study })).toBeInTheDocument()
  })

  it('renomeia e apaga um baralho pelo modo de edição, com aviso', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    await createDeck(ctx, 'Alfa')
    await createDeck(ctx, 'Beta')
    renderApp('/', ctx)
    await user.click(await screen.findByRole('button', { name: t.today.edit }))

    await user.click(screen.getByRole('button', { name: `${t.decks.rename}: Alfa` }))
    const name = await screen.findByLabelText(t.decks.nameLabel)
    await user.clear(name)
    await user.type(name, 'Omega')
    await user.click(screen.getByRole('button', { name: t.decks.save }))
    expect(await screen.findByText(t.decks.renamed('Omega'))).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Omega', level: 2 })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: `${t.decks.delete}: Beta` }))
    await user.click(await screen.findByRole('button', { name: t.decks.confirmDelete }))
    expect(await screen.findByText(t.decks.deleted('Beta'))).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Beta', level: 2 })).toBeNull(),
    )
  })

  it('newPerDay = 0 com só cartões novos: 0 novos e Estudar tudo desabilitado', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Inglês')
    await addNote(ctx, a.id, 2)
    await saveSettings(ctx, { newPerDay: 0 })
    renderApp('/', ctx)
    expect(await screen.findByText(t.today.summary(0, 0, 0))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t.today.studyAll })).toBeDisabled()
    expect(screen.queryByRole('link', { name: t.today.studyAll })).toBeNull()
    const li = screen
      .getByRole('heading', { name: 'Inglês', level: 2 })
      .closest('li') as HTMLElement
    expect(within(li).getByRole('button', { name: t.decks.study })).toBeDisabled()
  })

  it('limite diário de novos esgotado mas sobram novos: Estudar tudo continua ativo e libera mais um lote misturado', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Inglês')
    await createDeck(ctx, 'Vazio')
    const b = await createDeck(ctx, 'Francês')
    await addNote(ctx, a.id, 3)
    await addNote(ctx, b.id, 3)
    await saveSettings(ctx, { newPerDay: 2 })
    // Usa o orçamento do dia (2 novos) e nada fica vencido.
    for (const card of (await ctx.db.cardState.toArray()).slice(0, 2)) {
      await reviewCard(ctx, card.id, 3, 1000)
    }
    renderApp('/', ctx)
    const link = await screen.findByRole('link', { name: t.today.studyAll })
    expect(link).toHaveAttribute('href', '/revisao?mais=true')
  })

  it('ao bater a meta mostra 100% e "Meta do dia atingida"', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Inglês')
    await addNote(ctx, a.id, 2)
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    renderApp('/', ctx)
    await screen.findByRole('heading', { name: 'Inglês', level: 2 })
    expect(screen.getByRole('progressbar', { name: t.today.goalLabel })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
    const card = (await ctx.db.cardState.toArray())[0]
    await act(async () => {
      await reviewCard(ctx, card?.id as string, 3, 1000)
    })
    expect(await screen.findByText(t.today.goalMet)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: t.today.goalLabel })).toHaveAttribute(
      'aria-valuenow',
      '100',
    )
  })

  it('virada do dia com o app aberto zera o dia sem recarregar', async () => {
    const ctx = makeTestCtx()
    const a = await createDeck(ctx, 'Inglês')
    await addNote(ctx, a.id, 3)
    await saveSettings(ctx, {
      timezone: 'UTC',
      dayRolloverHour: 4,
      dailyGoal: { target: 5, orClearDue: false },
    })
    renderApp('/', ctx)
    await screen.findByRole('heading', { name: 'Inglês', level: 2 })
    const card = (await ctx.db.cardState.toArray())[0]
    await act(async () => {
      await reviewCard(ctx, card?.id as string, 3, 1000)
    })
    expect(await screen.findByText(/meta 20%/)).toBeInTheDocument()
    // passou das 4 h do dia seguinte (UTC) e a aba volta a ficar visível
    ctx.set(Date.UTC(2026, 0, 6, 5, 0, 0))
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByText(/meta 0%/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: t.today.goalLabel })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
  })

  describe('sequência', () => {
    const TODAY: StudyDay = '2026-01-05'

    async function setup(offsets: number[]) {
      const ctx = makeTestCtx()
      ctx.set(Date.UTC(2026, 0, 5, 12))
      await saveSettings(ctx, { timezone: 'UTC', dayRolloverHour: 4 })
      for (const o of offsets) {
        const studyDay = addDays(TODAY, o)
        await ctx.db.dayMarks.put({
          id: `mark-${studyDay}`,
          userId: LOCAL_USER_ID,
          studyDay,
          goalMetAt: ctx.now() + o * 86_400_000,
        })
      }
      await createDeck(ctx, 'Inglês')
      return ctx
    }

    it('mostra a sequência atual com rótulo acessível', async () => {
      const ctx = await setup([-3, -2, -1])
      renderApp('/', ctx)
      expect(await screen.findByLabelText(t.streak.label(3))).toBeInTheDocument()
    })

    it('tocar na chama abre a tela de Progresso', async () => {
      const user = userEvent.setup()
      const ctx = await setup([-3, -2, -1])
      renderApp('/', ctx)
      await user.click(await screen.findByLabelText(t.streak.label(3)))
      expect(await screen.findByRole('heading', { level: 1, name: t.progress.title })).toBeVisible()
    })

    it('a chama fica apagada até a meta de hoje', async () => {
      const ctx = await setup([-3, -2, -1])
      renderApp('/', ctx)
      const el = await screen.findByLabelText(t.streak.label(3))
      expect(el).toHaveAttribute('data-lit', 'false')
    })

    it('a chama fica acesa depois da meta de hoje', async () => {
      const ctx = await setup([-3, -2, -1, 0])
      renderApp('/', ctx)
      const el = await screen.findByLabelText(t.streak.label(4))
      expect(el).toHaveAttribute('data-lit', 'true')
    })

    it('mostra as proteções em estoque ao lado da chama', async () => {
      const ctx = await setup([-7, -6, -5, -4, -3, -2, -1])
      renderApp('/', ctx)
      const el = await screen.findByLabelText(t.streak.freezesLabel(1))
      expect(el).toHaveAttribute('data-empty', 'false')
      expect(el).toHaveTextContent('1')
    })

    it('o floco informa em quantos dias de meta vem a próxima proteção (dica e clique)', async () => {
      const user = userEvent.setup()
      const ctx = await setup([-3, -2, -1])
      renderApp('/', ctx)
      const el = await screen.findByLabelText(t.streak.freezesLabel(0))
      expect(el).toHaveAttribute('title', t.streak.nextFreeze(4))
      await user.click(el)
      expect(await screen.findByText(t.streak.nextFreeze(4))).toBeInTheDocument()
    })

    it('próxima proteção no singular quando falta 1 dia', async () => {
      expect(t.streak.nextFreeze(1)).toBe('Falta 1 dia de meta cumprida para a próxima proteção')
      expect(t.streak.nextFreeze(4)).toBe('Faltam 4 dias de meta cumprida para a próxima proteção')
    })

    it('sem proteções: mostra 0 em cinza', async () => {
      const ctx = await setup([-2, -1])
      renderApp('/', ctx)
      const el = await screen.findByLabelText(t.streak.freezesLabel(0))
      expect(el).toHaveAttribute('data-empty', 'true')
      expect(el).toHaveTextContent('0')
    })

    it('sem nenhum dia: sem número, sem aviso', async () => {
      const ctx = await setup([])
      renderApp('/', ctx)
      await screen.findByRole('heading', { name: 'Inglês', level: 2 })
      expect(screen.queryByLabelText(/dias? seguidos?/)).toBeNull()
      expect(screen.queryByText(t.streak.noticeBroken)).toBeNull()
      expect(screen.queryByText(/proteç(ão|ões) salva/)).toBeNull()
    })

    it('aviso de proteção usada', async () => {
      const ctx = await setup([-8, -7, -6, -5, -4, -3, -2])
      renderApp('/', ctx)
      expect(await screen.findByText(t.streak.noticeFrozen(1))).toBeInTheDocument()
    })

    it('aviso de quebra', async () => {
      const ctx = await setup([-4, -3])
      renderApp('/', ctx)
      expect(await screen.findByText(t.streak.noticeBroken)).toBeInTheDocument()
    })

    it('o aviso some quando a meta de hoje é cumprida', async () => {
      const ctx = await setup([-4, -3, 0])
      renderApp('/', ctx)
      await screen.findByLabelText(t.streak.label(1))
      expect(screen.queryByText(t.streak.noticeBroken)).toBeNull()
    })
  })
})
