import type { Rating } from '@kioku/core'
import { eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../../test/harness'
import type { Db } from '../db/client'
import { fsrsRuns, reviewLogs, settings } from '../db/schema'
import type { OptimizeFn, OptimizeResult } from './optimizer'
import { runOptimizations } from './run-optimizations'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0)
const P0 = Array.from({ length: 21 }, (_, i) => 0.1 * (i + 1))
const P1 = Array.from({ length: 21 }, (_, i) => 0.2 * (i + 1))

async function addUser(db: Db, userId: string, fsrsParams: number[] | null = null) {
  await db.insert(settings).values({
    userId,
    seq: 0,
    timezone: 'UTC',
    dayRolloverHour: 4,
    dailyGoal: { target: 20, orClearDue: true },
    targetRetention: 0.9,
    newPerDay: 10,
    fsrsParams,
    reminderAt: null,
    updatedAt: 1,
  })
}

/** `n` revisões espalhadas em cartões de 2 revisões cada (dia 1 e dia 2 de janeiro). */
async function addLogs(db: Db, userId: string, n: number, prefix = 'l') {
  const rows = Array.from({ length: n }, (_, i) => {
    const card = Math.floor(i / 2)
    const second = i % 2 === 1
    const day = second ? '2026-01-03' : '2026-01-01'
    return {
      userId,
      id: `${prefix}${userId}-${i}`,
      seq: 1,
      cardId: `${userId}-c${card}`,
      rating: 3 as Rating,
      reviewedAt: Date.parse(`${day}T12:00:00Z`) + i,
      durationMs: 1000,
      studyDay: day,
    }
  })
  for (let i = 0; i < rows.length; i += 500)
    await db.insert(reviewLogs).values(rows.slice(i, i + 500))
}

const better: OptimizeFn = async () => ({ params: P1, lossBefore: 0.5, lossAfter: 0.4 })
const result =
  (r: Partial<OptimizeResult>): OptimizeFn =>
  async () => ({
    params: P1,
    lossBefore: 0.5,
    lossAfter: 0.4,
    ...r,
  })

describe('runOptimizations', () => {
  it('999 revisões: pula, sem linha em fsrs_runs e sem tocar nas configurações', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addLogs(db, 'u1', 999)
    const out = await runOptimizations(db, NOW, better)
    expect(out).toEqual({ users: 1, applied: 0, skipped: 1, failed: 0 })
    expect(await db.select().from(fsrsRuns)).toHaveLength(0)
    const [s] = await db.select().from(settings).where(eq(settings.userId, 'u1'))
    expect(s?.fsrsParams).toBeNull()
    expect(s?.seq).toBe(0)
  })

  it('1.000 revisões e erro menor: grava os pesos, avança seq e updatedAt, registra a execução', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', P0)
    await addLogs(db, 'u1', 1000)
    const out = await runOptimizations(db, NOW, better)
    expect(out).toEqual({ users: 1, applied: 1, skipped: 0, failed: 0 })
    const [s] = await db.select().from(settings).where(eq(settings.userId, 'u1'))
    expect(s?.fsrsParams).toEqual(P1)
    expect(s?.updatedAt).toBe(NOW)
    expect(s?.seq).toBeGreaterThan(0)
    const [run] = await db.select().from(fsrsRuns)
    expect(run).toMatchObject({
      userId: 'u1',
      ranAt: NOW,
      reviewCount: 1000,
      applied: true,
      lossBefore: 0.5,
      lossAfter: 0.4,
      paramsBefore: P0,
      paramsAfter: P1,
    })
  })

  it('erro igual ou maior: não aplica, mas registra', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', P0)
    await addLogs(db, 'u1', 1000)
    const out = await runOptimizations(db, NOW, result({ lossAfter: 0.5 }))
    expect(out.applied).toBe(0)
    const [s] = await db.select().from(settings)
    expect(s?.fsrsParams).toEqual(P0)
    expect((await db.select().from(fsrsRuns))[0]?.applied).toBe(false)
  })

  it('pesos inválidos (20 valores ou NaN): não aplica', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addLogs(db, 'u1', 1000)
    expect((await runOptimizations(db, NOW, result({ params: P1.slice(1) }))).applied).toBe(0)
    expect(
      (await runOptimizations(db, NOW + 1, result({ params: [...P1.slice(1), Number.NaN] })))
        .applied,
    ).toBe(0)
    const [s] = await db.select().from(settings)
    expect(s?.fsrsParams).toBeNull()
  })

  it('só roda de novo com 500 revisões novas desde a última aplicada', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addLogs(db, 'u1', 1000)
    expect((await runOptimizations(db, NOW, better)).applied).toBe(1)
    await addLogs(db, 'u1', 100, 'm')
    expect((await runOptimizations(db, NOW + 1, better)).skipped).toBe(1)
    await addLogs(db, 'u1', 400, 'n')
    expect((await runOptimizations(db, NOW + 2, better)).applied).toBe(1)
  })

  it('um usuário que falha não impede os outros', async () => {
    const { db } = await createTestApp()
    for (const u of ['a', 'b']) {
      await addUser(db, u)
      await addLogs(db, u, 1000)
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    let calls = 0
    const flaky: OptimizeFn = async (items, cur) => {
      if (calls++ === 0) throw new Error('boom')
      return better(items, cur)
    }
    const out = await runOptimizations(db, NOW, flaky)
    spy.mockRestore()
    expect(out).toMatchObject({ users: 2, applied: 1, failed: 1 })
    const runs = await db.select().from(fsrsRuns)
    expect(runs.filter((r) => !r.applied)).toHaveLength(1)
  })

  it('updatedAt nunca recua: com configurações mais novas que o relógio do cron, fica 1 ms acima', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await db
      .update(settings)
      .set({ updatedAt: NOW + 5000 })
      .where(eq(settings.userId, 'u1'))
    await addLogs(db, 'u1', 1000)
    await runOptimizations(db, NOW, better)
    const [s] = await db.select().from(settings)
    expect(s?.updatedAt).toBe(NOW + 5001)
  })

  it('se um aparelho reverteu os pesos aplicados, a próxima semana tenta de novo', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addLogs(db, 'u1', 1000)
    expect((await runOptimizations(db, NOW, better)).applied).toBe(1)
    // O sync de um aparelho atrasado devolveu os pesos antigos.
    await db.update(settings).set({ fsrsParams: null }).where(eq(settings.userId, 'u1'))
    expect((await runOptimizations(db, NOW + 1, better)).applied).toBe(1)
  })
})
