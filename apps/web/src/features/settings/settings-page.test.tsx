import { createDeck, createNote, getSettings } from '@kioku/data'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { captureDownloads } from '../../test-downloads'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

afterEach(() => vi.restoreAllMocks())

describe('SettingsPage', () => {
  it('salva novos por dia ao sair do campo', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/ajustes')
    const field = await screen.findByLabelText(t.settings.study.newPerDay)
    await user.clear(field)
    await user.type(field, '10')
    await user.tab()
    await waitFor(async () => expect((await getSettings(ctx)).newPerDay).toBe(10))
  })

  it('retenção fora de 70–99 mostra o erro, não grava e mantém o texto digitado', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/ajustes')
    const before = (await getSettings(ctx)).targetRetention
    const field = await screen.findByLabelText(t.settings.study.retention)
    await user.clear(field)
    await user.type(field, '120')
    await user.tab()
    expect(await screen.findByRole('alert')).toHaveTextContent('retenção')
    expect((await getSettings(ctx)).targetRetention).toBe(before)
    expect(field).toHaveValue(120)
  })

  it('virada do dia 25 → erro e nada gravado', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/ajustes')
    const before = (await getSettings(ctx)).dayRolloverHour
    const field = await screen.findByLabelText(t.settings.study.rollover)
    await user.clear(field)
    await user.type(field, '25')
    await user.tab()
    expect(await screen.findByRole('alert')).toHaveTextContent('virada do dia')
    expect((await getSettings(ctx)).dayRolloverHour).toBe(before)
  })

  it('meta e novos por dia têm min/max e recusam valores acima do int4 com o erro na tela', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/ajustes')
    const before = await getSettings(ctx)
    const goal = await screen.findByLabelText(t.settings.study.goal)
    const perDay = screen.getByLabelText(t.settings.study.newPerDay)
    expect(goal).toHaveAttribute('min', '1')
    expect(goal).toHaveAttribute('max', '2147483647')
    expect(perDay).toHaveAttribute('min', '0')
    expect(perDay).toHaveAttribute('max', '2147483647')

    await user.clear(perDay)
    await user.type(perDay, '3000000000')
    await user.tab()
    expect(await screen.findByRole('alert')).toHaveTextContent('novos por dia')
    expect((await getSettings(ctx)).newPerDay).toBe(before.newPerDay)

    await user.clear(goal)
    await user.type(goal, '2147483648')
    await user.tab()
    await waitFor(() =>
      expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContainEqual(
        expect.stringContaining('meta diária'),
      ),
    )
    expect((await getSettings(ctx)).dailyGoal.target).toBe(before.dailyGoal.target)
  })

  it('meta do dia e "ou zerar os vencidos"', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/ajustes')
    const goal = await screen.findByLabelText(t.settings.study.goal)
    await user.clear(goal)
    await user.type(goal, '7')
    await user.tab()
    await waitFor(async () => expect((await getSettings(ctx)).dailyGoal.target).toBe(7))
    await user.click(screen.getByLabelText(t.settings.study.orClear))
    await waitFor(async () => expect((await getSettings(ctx)).dailyGoal.orClearDue).toBe(false))
  })

  it('tema Escuro aplica data-mode="dark"', async () => {
    const user = userEvent.setup()
    renderApp('/ajustes')
    await user.click(await screen.findByLabelText(t.settings.appearance.modes.dark))
    expect(document.documentElement.dataset.mode).toBe('dark')
    await user.click(screen.getByLabelText(t.settings.appearance.modes.light))
    expect(document.documentElement.dataset.mode).toBe('light')
  })

  it('exporta o CSV de tudo', async () => {
    const user = userEvent.setup()
    const files = captureDownloads()
    const ctx = makeTestCtx()
    const d = await createDeck(ctx, 'Inglês')
    await createNote(ctx, {
      deckId: d.id,
      type: 'basico',
      front: 'ubiquitous',
      back: 'x',
      tags: [],
    })
    renderApp('/ajustes', ctx)
    await user.click(await screen.findByRole('button', { name: t.settings.data.exportCsv }))
    await waitFor(() => expect(files).toHaveLength(1))
    expect(files[0]?.name).toMatch(/\.csv$/)
    expect(await files[0]?.blob.text()).toContain('ubiquitous')
  })
})

describe('SettingsPage · sem rolagem horizontal', () => {
  it('seletor de fuso e campos numéricos podem encolher e nunca passam da largura do cartão', async () => {
    renderApp('/ajustes')
    const fields = [
      await screen.findByLabelText(t.settings.study.timezone),
      await screen.findByLabelText(t.settings.study.goal),
      await screen.findByLabelText(t.settings.study.newPerDay),
    ]
    for (const f of fields) expect(f).toHaveClass('min-w-0', 'max-w-full')
  })

  it('o campo de hora do lembrete também', async () => {
    renderApp('/ajustes')
    expect(await screen.findByLabelText(t.settings.reminder.time)).toHaveClass(
      'min-w-0',
      'max-w-full',
    )
  })
})
