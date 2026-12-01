import { expect, test } from 'vitest'
import { formatInterval } from './interval-format'

test.each([
  [60_000, '1min'],
  [10 * 60_000, '10min'],
  [3 * 3_600_000, '3h'],
  [86_400_000, '1d'],
  [12 * 86_400_000, '12d'],
  [45 * 86_400_000, '2 meses'],
  [30 * 86_400_000, '1 mês'],
  [400 * 86_400_000, '1,1 ano'],
  [800 * 86_400_000, '2,2 anos'],
])('formatInterval(%i) = %s', (ms, out) => expect(formatInterval(ms)).toBe(out))
