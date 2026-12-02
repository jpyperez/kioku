import { addDays, type StudyDay } from '@kioku/core'
import { LOCAL_USER_ID, saveSettings } from '@kioku/data'
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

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
  return ctx
}

describe('ProgressPage', () => {
  it('usuário novo: título, heatmap vazio e conquistas bloqueadas', async () => {
    renderApp('/progresso', await setup([]))
    expect(await screen.findByRole('heading', { level: 1, name: t.progress.title })).toBeVisible()
    expect(
      await screen.findByRole('img', { name: t.progress.heatmapLabel(0, 0) }),
    ).toBeInTheDocument()
    const section = screen
      .getByRole('heading', { name: t.progress.achievementsHeading })
      .closest('section') as HTMLElement
    expect(within(section).getAllByRole('listitem')).toHaveLength(6)
    expect(screen.queryByText(t.progress.unlocked)).toBeNull()
    expect(screen.getByText(t.progress.achievementProgress(0, 7))).toBeInTheDocument()
    expect(screen.getByText(t.progress.legend.frozen)).toBeInTheDocument()
  })

  it('com histórico: 7 dias seguidos desbloqueia a conquista', async () => {
    renderApp('/progresso', await setup([-7, -6, -5, -4, -3, -2, -1]))
    expect(await screen.findByRole('img', { name: t.progress.heatmapLabel(7, 0) })).toBeVisible()
    const item = screen
      .getByText(t.progress.achievementName('streak-7'))
      .closest('li') as HTMLElement
    expect(within(item).getByText(t.progress.unlocked)).toBeInTheDocument()
    expect(screen.getAllByText(t.progress.unlocked)).toHaveLength(1)
    expect(item.className).toContain('border-accent')
    expect(item.className).not.toContain('border-line')
    const locked = screen
      .getByText(t.progress.achievementName('streak-30'))
      .closest('li') as HTMLElement
    expect(locked.className).toContain('border-line')
    expect(locked.className).not.toContain('border-accent')
    expect(locked.className).not.toContain('opacity')
  })

  it('protegido: dia salvo por proteção conta como protegido', async () => {
    const offsets = [-14, -13, -12, -11, -10, -9, -8, -6, -5, -4, -3, -2, -1]
    renderApp('/progresso', await setup(offsets))
    expect(await screen.findByRole('img', { name: t.progress.heatmapLabel(13, 1) })).toBeVisible()
  })

  it('retenção e carga: poucos dados mostram o aviso; com dados mostram a porcentagem', async () => {
    const ctx = await setup([])
    renderApp('/progresso', ctx)
    expect(await screen.findByText(t.progress.retentionFew(0, 20))).toBeInTheDocument()
    expect(screen.getByText(t.progress.upcoming(0, 0))).toBeInTheDocument()
  })

  it('mostra a retenção quando há revisões suficientes e a carga já agendada', async () => {
    const ctx = await setup([])
    const row = (i: number, n: 'a' | 'b', rating: 1 | 3, day: string) => ({
      id: `${n}${i}`,
      userId: LOCAL_USER_ID,
      cardId: `c${i}`,
      rating,
      reviewedAt: Date.UTC(2026, 0, n === 'a' ? 2 : 5, 12),
      durationMs: 1000,
      studyDay: day,
    })
    const ids = Array.from({ length: 20 }, (_, i) => i)
    await ctx.db.reviewLogs.bulkAdd(
      ids.flatMap((i) => [row(i, 'a', 3, '2026-01-02'), row(i, 'b', i < 5 ? 1 : 3, '2026-01-05')]),
    )
    await ctx.db.cardState.add({
      id: 'x',
      noteId: 'n',
      deckId: 'd',
      ordinal: 0,
      memory: {} as never,
      due: ctx.now() + 86_400_000,
      isNew: false,
      active: true,
    })
    renderApp('/progresso', ctx)
    expect(await screen.findByText(t.progress.retention(75))).toBeInTheDocument()
    expect(screen.getByText(t.progress.upcoming(1, 1))).toBeInTheDocument()
  })
})
