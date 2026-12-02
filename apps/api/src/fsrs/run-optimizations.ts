import { buildFsrsItems, isEligibleForOptimization, newId, validateFsrs6Params } from '@kioku/core'
import { and, count, desc, eq, sql } from 'drizzle-orm'
import type { Db } from '../db/client'
import { fsrsRuns, reviewLogs, settings } from '../db/schema'
import { errorTag } from '../log'
import type { OptimizeFn } from './optimizer'

/**
 * Otimiza os pesos FSRS-6 de cada usuário elegível e grava só se o erro melhorar. Cada tentativa
 * fica em `fsrs_runs`; os pesos entram em `settings` pelo mesmo caminho do sync (`seq` novo),
 * então os aparelhos os recebem no próximo pull. Um usuário que falha não impede os outros.
 */
export async function runOptimizations(
  db: Db,
  now: number,
  optimize: OptimizeFn,
): Promise<{ users: number; applied: number; skipped: number; failed: number }> {
  const out = { users: 0, applied: 0, skipped: 0, failed: 0 }
  const users = await db
    .select({ userId: settings.userId, fsrsParams: settings.fsrsParams })
    .from(settings)
  out.users = users.length

  for (const u of users) {
    try {
      const [{ total = 0 } = {}] = await db
        .select({ total: count() })
        .from(reviewLogs)
        .where(eq(reviewLogs.userId, u.userId))
      const [last] = await db
        .select({ reviewCount: fsrsRuns.reviewCount, paramsAfter: fsrsRuns.paramsAfter })
        .from(fsrsRuns)
        .where(and(eq(fsrsRuns.userId, u.userId), eq(fsrsRuns.applied, true)))
        .orderBy(desc(fsrsRuns.ranAt))
        .limit(1)
      // Se um aparelho atrasado devolveu os pesos antigos, a última aplicação não vale mais.
      const holds =
        last !== undefined && JSON.stringify(last.paramsAfter) === JSON.stringify(u.fsrsParams)
      if (!isEligibleForOptimization(total, total - (holds ? last.reviewCount : 0))) {
        out.skipped++
        continue
      }

      const logs = await db
        .select({
          id: reviewLogs.id,
          cardId: reviewLogs.cardId,
          rating: reviewLogs.rating,
          reviewedAt: reviewLogs.reviewedAt,
          studyDay: reviewLogs.studyDay,
        })
        .from(reviewLogs)
        .where(eq(reviewLogs.userId, u.userId))
      const base = { id: newId(), userId: u.userId, ranAt: now, reviewCount: total }

      let res: Awaited<ReturnType<OptimizeFn>>
      try {
        res = await optimize(buildFsrsItems(logs), u.fsrsParams)
      } catch (err) {
        console.error('fsrs optimize failed', errorTag(err))
        await db.insert(fsrsRuns).values({ ...base, applied: false, paramsBefore: u.fsrsParams })
        out.failed++
        continue
      }

      const apply = validateFsrs6Params(res.params) && res.lossAfter < res.lossBefore
      await db.transaction(async (tx) => {
        await tx.insert(fsrsRuns).values({
          ...base,
          lossBefore: res.lossBefore,
          lossAfter: res.lossAfter,
          applied: apply,
          paramsBefore: u.fsrsParams,
          paramsAfter: validateFsrs6Params(res.params) ? res.params : null,
        })
        if (apply) {
          await tx
            .update(settings)
            // `updatedAt` nunca recua: com configurações mais novas que `now`, o LWW do sync
            // descartaria os pesos novos.
            .set({
              fsrsParams: res.params,
              updatedAt: sql`greatest(${settings.updatedAt} + 1, ${now}::bigint)`,
              seq: sql`nextval('sync_seq')`,
            })
            .where(eq(settings.userId, u.userId))
        }
      })
      if (apply) out.applied++
      else out.skipped++
    } catch (err) {
      console.error('fsrs run failed', errorTag(err))
      out.failed++
    }
  }
  return out
}
