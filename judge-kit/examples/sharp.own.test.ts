// EXAMPLE participant suite — "sharp": the 6 validated oracle tests from
// reference/src/pricing/engine.oracle.test.ts (a strong first harness: rounding
// midpoint, best-for-customer, both tie-breaks). Expected Bug Hunter score:
// 3/7 kills — it never probes date boundaries, segments, BOGO repeats, or
// threshold-on-nets, so m02/m03/m05/m06 survive.
import { describe, expect, it } from 'vitest'
import { priceOrder } from './engine'

describe('oracle edge tests (hand-computed)', () => {
  it('half-up rounding: energy 15% = 2.175 -> 2.18 (2026-07-22, hydration expired)', () => {
    // p-energy-4 7.25 × 2 = 14.50 gross; only promo-bev15 (15%) active on 07-22
    // 14.50 × 0.15 = 2.175 -> half-up 2.18; net 14.50 - 2.18 = 12.32
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-07-22' })
    expect(r.lines[0].discount).toBe(2.18)
    expect(r.lines[0].net).toBe(12.32)
    expect(r.lines[0].appliedPromoId).toBe('promo-bev15')
  })

  it('selection: 15% beats 10% on energy (2026-07-20, both active)', () => {
    // 07-20: promo-hydration-10 (10%) still valid (validTo 07-20 inclusive) AND promo-bev15 (15%)
    // best-for-customer -> 15%: 14.50 × 0.15 = 2.175 -> 2.18
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].discount).toBe(2.18)
    expect(r.lines[0].appliedPromoId).toBe('promo-bev15')
  })

  it('one percent promo applies across multiple lines (2026-07-22)', () => {
    // water 5.49×4=21.96 -> 15% 3.294->3.29 net 18.67 ; energy 7.25×2=14.50 -> 2.18 net 12.32
    // subtotal 18.67 + 12.32 = 30.99 ; independent account -> no threshold
    const r = priceOrder({
      lines: [{ productId: 'p-water-24', qty: 4 }, { productId: 'p-energy-4', qty: 2 }],
      accountId: 'a-101', date: '2026-07-22',
    })
    expect(r.lines[0].discount).toBe(3.29)
    expect(r.lines[1].discount).toBe(2.18)
    expect(r.lines.every((l) => l.appliedPromoId === 'promo-bev15')).toBe(true)
    expect(r.subtotal).toBe(30.99)
    expect(r.total).toBe(30.99)
  })

  it('cola qty 3: BOGO (8.99) beats 15% (4.05) (2026-07-20)', () => {
    // 8.99×3=26.97; bogo floor(3/3)=1 free -> 8.99 off ; 15% -> 4.0455->4.05 ; bogo wins
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].discount).toBe(8.99)
    expect(r.lines[0].net).toBe(17.98)
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
  })

  it('cola qty 2: BOGO yields 0 -> not applicable -> 15% wins by validFrom tie-break (2026-07-20)', () => {
    // bogo floor(2/3)=0 -> discount 0 -> not applicable (SPEC 5.3)
    // promo-bev-alt & promo-bev15 both 15% -> 17.98×0.15=2.697->2.70 ; tie -> earlier validFrom
    // bev-alt (06-15) < bev15 (07-01) -> bev-alt wins
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 2 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].discount).toBe(2.70)
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
  })

  it('threshold tie-break: lexicographic id when amountOff ties (snacks net = 61 >= 60)', () => {
    // trailmix 6.10×10=61.00 (no snack line promo in July) ; both snack thresholds qualify,
    // both amountOff 6 -> tie -> earlier validFrom (same) -> lexicographic id
    // "promo-snack-thresh" < "promo-snack-thresh2" -> wins ; total 61.00 - 6 = 55.00
    const r = priceOrder({ lines: [{ productId: 'p-trailmix', qty: 10 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.orderLevel.discount).toBe(6)
    expect(r.total).toBe(55.00)
  })
})
