import { createDeck, createNote, setDeckScratchpad } from '@kioku/data'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

async function setup(count = 2, path = '/revisao') {
  const ctx = makeTestCtx()
  const deck = await createDeck(ctx, 'Inglês')
  for (let i = 0; i < count; i++) {
    await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: `frente ${i}`,
      back: `verso ${i}`,
      tags: [],
    })
    ctx.advance(1000)
  }
  const view = renderApp(path, ctx)
  return { user: userEvent.setup(), deck, ...view }
}

// Os cartões novos vêm em ordem aleatória; 0.999 mantém a ordem de criação nos testes.
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.999)
})
afterEach(() => vi.restoreAllMocks())

describe('ReviewPage', () => {
  it('mostrar resposta revela o verso e 4 botões com rótulos e intervalos', async () => {
    const { user } = await setup()
    expect(await screen.findByText('frente 0')).toBeInTheDocument()
    expect(screen.queryByText('verso 0')).toBeNull()
    await user.click(screen.getByRole('button', { name: t.review.show }))
    expect(await screen.findByText('verso 0')).toBeInTheDocument()
    for (const g of ['Errei', 'Difícil', 'Bom', 'Fácil']) {
      expect(
        screen.getByRole('button', { name: new RegExp(`^${g}, próximo em .+`) }),
      ).toBeInTheDocument()
    }
  })

  it('clicar em Bom avança para o próximo cartão', async () => {
    const { user } = await setup()
    await user.click(await screen.findByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: /^Bom,/ }))
    expect(await screen.findByText('frente 1')).toBeInTheDocument()
    expect(screen.getByText('2 / 2')).toBeInTheDocument()
  })

  it('Errei faz o cartão voltar mais tarde na sessão (o total cresce)', async () => {
    const { user } = await setup()
    await user.click(await screen.findByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: /^Errei,/ }))
    expect(await screen.findByText('frente 1')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })

  it('Espaço revela e 3 dá Bom; 1 antes de revelar não faz nada', async () => {
    const { user, ctx } = await setup()
    await screen.findByText('frente 0')
    await user.keyboard('1')
    expect(await ctx.db.reviewLogs.count()).toBe(0)
    expect(screen.getByText('frente 0')).toBeInTheDocument()
    await user.keyboard(' ')
    expect(await screen.findByText('verso 0')).toBeInTheDocument()
    await user.keyboard('3')
    expect(await screen.findByText('frente 1')).toBeInTheDocument()
    const logs = await ctx.db.reviewLogs.toArray()
    expect(logs.map((l) => l.rating)).toEqual([3])
  })

  it('Esc volta para Hoje', async () => {
    const { user, router } = await setup()
    await screen.findByText('frente 0')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('estado vazio com link para Hoje', async () => {
    await setup(0)
    expect(await screen.findByText(t.review.empty)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.review.toToday })).toHaveAttribute('href', '/')
  })

  it('termina a sessão', async () => {
    const { user } = await setup(1)
    await user.click(await screen.findByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: /^Fácil,/ }))
    expect(await screen.findByText(t.review.done)).toBeInTheDocument()
  })

  it('os 4 botões de nota têm exatamente as mesmas classes', async () => {
    const { user } = await setup()
    await user.click(await screen.findByRole('button', { name: t.review.show }))
    const buttons = await screen.findAllByRole('button', { name: /próximo em/ })
    expect(buttons).toHaveLength(4)
    const classes = buttons.map((b) => b.className)
    expect(new Set(classes).size).toBe(1)
  })

  it('mostra o nome do baralho (ou Tudo) e a barra de progresso', async () => {
    const { deck } = await setup(2, '/revisao')
    expect(await screen.findByText(t.review.all)).toBeInTheDocument()
    const bar = await screen.findByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuemax', '2')
    expect(deck.name).toBe('Inglês')
  })
})

describe('ReviewPage · tamanho do texto', () => {
  async function renderWithFront(front: string) {
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Coreano')
    await createNote(ctx, { deckId: deck.id, type: 'basico', front, back: 'b', tags: [] })
    renderApp('/revisao', ctx)
    return front.trim()
  }

  it('um caractere só aparece centralizado e grande', async () => {
    await renderWithFront('파')
    const text = await screen.findByText('파')
    expect(text.closest('.rich-text')).toHaveClass('text-center')
  })

  it('texto médio também centraliza e texto longo mantém o tamanho padrão', async () => {
    await renderWithFront('frente média')
    expect((await screen.findByText('frente média')).closest('.rich-text')).toHaveClass(
      'text-center',
    )
  })

  it('texto longo não é centralizado nem ampliado', async () => {
    const long = 'uma frase bem longa com muito mais de quarenta caracteres no total'
    await renderWithFront(long)
    expect((await screen.findByText(long)).closest('.rich-text')).not.toHaveClass('text-center')
  })

  it('o contêiner do cartão rola quando os dois lados são enormes', async () => {
    await renderWithFront('파')
    await screen.findByText('파')
    expect(document.querySelector('.review-card')).toHaveClass('overflow-y-auto')
  })
})

describe('ReviewPage · sair', () => {
  it('o botão de sair usa um ícone e mantém o alvo de 44px', async () => {
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Qualquer')
    await createNote(ctx, { deckId: deck.id, type: 'basico', front: 'a', back: 'b', tags: [] })
    renderApp('/revisao', ctx)
    const exit = await screen.findByRole('link', { name: t.review.exit })
    expect(exit.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(exit).toHaveClass('min-h-11', 'min-w-11')
  })
})

describe('ReviewPage · cartão que transborda', () => {
  it('centraliza com margem automática num filho, para o topo continuar acessível ao rolar', async () => {
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Coreano')
    await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: '사랑해요',
      back: 'b',
      tags: [],
    })
    renderApp('/revisao', ctx)
    await screen.findByText('사랑해요')
    const card = document.querySelector('.review-card') as HTMLElement
    expect(card).not.toHaveClass('justify-center')
    expect(card.querySelector(':scope > .my-auto')).not.toBeNull()
  })
})

describe('ReviewPage · selo da resposta anterior', () => {
  async function twoCards() {
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Hiragana')
    for (const front of ['あ', 'い']) {
      await createNote(ctx, { deckId: deck.id, type: 'basico', front, back: 'x', tags: [] })
      ctx.advance(1000)
    }
    const view = renderApp('/revisao', ctx)
    return { user: userEvent.setup(), ...view }
  }

  it('o primeiro cartão da rodada não mostra selo', async () => {
    await twoCards()
    await screen.findByText('あ')
    expect(screen.queryByTestId('last-rating-badge')).toBeNull()
  })

  it('depois de dar uma nota, o cartão seguinte mostra o selo daquela nota', async () => {
    const { user } = await twoCards()
    await screen.findByText('あ')
    await user.click(screen.getByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: new RegExp(t.review.grades[1]) }))
    await screen.findByText('い')
    expect(screen.getByTestId('last-rating-badge')).toHaveAttribute('data-rating', '1')
  })

  it('o selo é só visual: fica escondido dos leitores de tela', async () => {
    const { user } = await twoCards()
    await screen.findByText('あ')
    await user.click(screen.getByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: new RegExp(t.review.grades[3]) }))
    await screen.findByText('い')
    expect(screen.getByTestId('last-rating-badge')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('ReviewPage · edição rápida e leeches', () => {
  it('botão de editar aparece só após revelar e atualiza o cartão sem sair da sessão', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Japonês')
    await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'シ',
      back: 'shi',
      tags: [],
    })
    const { router } = renderApp('/revisao', ctx)
    await screen.findByText('シ')
    expect(screen.queryByRole('button', { name: t.review.edit })).toBeNull()
    await user.click(screen.getByRole('button', { name: t.review.show }))
    await user.click(await screen.findByRole('button', { name: t.review.edit }))
    expect(router.state.location.pathname).toBe('/revisao')
    const front = await screen.findByLabelText(t.editor.front)
    await user.clear(front)
    await user.type(front, 'シ (shi)')
    await user.click(screen.getByRole('button', { name: t.editor.save }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('シ (shi)')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/revisao')
  })

  it('mostra aviso de cartão difícil só depois de revelar quando lapses >= 8', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Japonês')
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'ツ',
      back: 'tsu',
      tags: [],
    })
    const row = await ctx.db.cardState.get(`${note.id}:0`)
    if (!row) throw new Error('missing row')
    await ctx.db.cardState.update(`${note.id}:0`, { memory: { ...row.memory, lapses: 8 } })
    renderApp('/revisao', ctx)
    await screen.findByText('ツ')
    expect(screen.queryByRole('note')).toBeNull()
    await user.click(screen.getByRole('button', { name: t.review.show }))
    const notice = await screen.findByRole('note')
    expect(notice).toHaveTextContent(t.review.leechNotice(8))
    expect(notice.querySelector('button')).not.toBeNull()
  })
})

describe('ReviewPage · rascunho', () => {
  it('modo reverse abre rascunho só no cartão de volta (ordinal 1) e mantém após revelar', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Hiragana')
    await setDeckScratchpad(ctx, deck.id, 'reverse')
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'ida_e_volta',
      front: 'あ',
      back: 'a',
      tags: [],
    })
    // Simula cartão 0 já revisado para o próximo vencido ser o cartão 1 (volta).
    await ctx.db.cardState.update(`${note.id}:0`, {
      isNew: false,
      due: ctx.now() + 86_400_000,
    })
    await ctx.db.cardState.update(`${note.id}:1`, {
      isNew: false,
      due: ctx.now() - 1000,
    })
    renderApp('/revisao', ctx)
    expect(await screen.findByText('a')).toBeInTheDocument()
    expect(screen.getByTestId('scratchpad')).toBeInTheDocument()

    // Continua visível ao revelar a resposta para comparar
    await user.click(screen.getByRole('button', { name: t.review.show }))
    expect(await screen.findByText('あ')).toBeInTheDocument()
    expect(screen.getByTestId('scratchpad')).toBeInTheDocument()
  })

  it('botão de rascunho abre e fecha manualmente quando o baralho está desligado', async () => {
    const user = userEvent.setup()
    const ctx = makeTestCtx()
    const deck = await createDeck(ctx, 'Conceitos')
    await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'ATP',
      back: 'Energia',
      tags: [],
    })
    renderApp('/revisao', ctx)
    await screen.findByText('ATP')
    expect(screen.queryByTestId('scratchpad')).toBeNull()

    const toggle = screen.getByRole('button', { name: t.review.scratchpadToggle })
    await user.click(toggle)
    expect(screen.getByTestId('scratchpad')).toBeInTheDocument()
    await user.click(toggle)
    expect(screen.queryByTestId('scratchpad')).toBeNull()
  })
})
