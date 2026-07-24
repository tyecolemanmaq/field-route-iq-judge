// EXAMPLE participant suite — "lazy": one trivial happy-path test, no
// hand-computed edge cases. Expected Bug Hunter score: 0/7 kills (every
// mutant prices an empty cart identically to the reference).
import { expect, it } from 'vitest'
import { priceOrder } from './engine'

it('prices an empty cart to zero', () => {
  const r = priceOrder({ lines: [], accountId: 'a-101', date: '2026-07-20' })
  expect(r.lines).toEqual([])
  expect(r.subtotal).toBe(0)
  expect(r.total).toBe(0)
})
