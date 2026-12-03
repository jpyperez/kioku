import { createDeck } from '@kioku/data'
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

vi.mock('@kioku/data', async (orig) => ({
  ...(await orig<typeof import('@kioku/data')>()),
  getStreakSummary: vi.fn(async () => {
    throw new Error('falha ao ler a sequência')
  }),
}))

describe('TodayPage: falha na consulta da sequência', () => {
  it('abre mesmo assim, só sem a chama e o floco', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ctx = makeTestCtx()
    await createDeck(ctx, 'Inglês')
    renderApp('/', ctx)
    expect(await screen.findByRole('heading', { name: 'Inglês', level: 2 })).toBeInTheDocument()
    expect(screen.queryByText(t.common.loading)).toBeNull()
    expect(screen.queryByLabelText(t.streak.freezesLabel(0))).toBeNull()
  })
})
