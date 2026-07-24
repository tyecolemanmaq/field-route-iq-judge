// EXAMPLE participant suite — "thorough": the 6 sharp oracle tests plus
// hand-computed oracles for every remaining fault cluster: date boundaries
// (validTo inclusive), segment eligibility (line + order level), BOGO repeat
// groups, and threshold-on-nets-not-gross. Expected Bug Hunter score: 7/7.
// Every expected value is hand-computed from the seed JSON (arithmetic in the
// comments) and validated against the reference engine.
import { describe, expect, it } from 'vitest'
import { priceOrder } from './engine'

describe('rounding and selection (sharp set)', () => {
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

describe('date boundaries (SPEC §4: both endpoints inclusive)', () => {
  it('cola BOGO still applies on its validTo day 2026-07-25', () => {
    // promo-cola-bogo validTo 07-25 INCLUSIVE. 8.99×3=26.97; floor(3/3)=1 free
    // -> 8.99 off (beats 15% = 4.0455 -> 4.05); net 17.98
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-25' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(8.99)
    expect(r.lines[0].net).toBe(17.98)
  })

  it('cola BOGO is gone the day after validTo (2026-07-26): percent tie -> bev-alt', () => {
    // bogo expired; bev15 & bev-alt tie at 26.97×0.15=4.0455 -> 4.05
    // earlier validFrom: bev-alt (06-15) beats bev15 (07-01); net 26.97-4.05=22.92
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-26' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
    expect(r.lines[0].discount).toBe(4.05)
    expect(r.lines[0].net).toBe(22.92)
  })
})

describe('BOGO repeats per complete group (SPEC §3.2)', () => {
  it('cola buy2get1 qty 7 -> floor(7/3) = 2 groups -> 2 free units', () => {
    // gross 7×8.99=62.93; 2 free -> 17.98 off (15% = 9.4395 -> 9.44 loses); net 44.95
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 7 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(17.98)
    expect(r.lines[0].net).toBe(44.95)
  })

  it('choc buy3get2 qty 10 -> floor(10/5) = 2 groups -> 4 free units', () => {
    // gross 10×1.99=19.90; 4 free -> 7.96 off; net 11.94 (snacks net < 50 -> no threshold)
    const r = priceOrder({ lines: [{ productId: 'p-choc-bar', qty: 10 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-choc-bogo')
    expect(r.lines[0].discount).toBe(7.96)
    expect(r.lines[0].net).toBe(11.94)
    expect(r.orderLevel.appliedPromoId).toBeNull()
  })
})

describe('segment eligibility (SPEC §4)', () => {
  it('premium-only dairy promo does NOT apply to an independent account', () => {
    // a-101 independent; promo-premium-dairy eligibleSegments ["premium"] ->
    // ignored entirely. yogurt 3×5.89=17.67, no other dairy promo -> net = gross
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].discount).toBe(0)
    expect(r.lines[0].net).toBe(17.67)
  })

  it('premium-only dairy promo DOES apply to a premium account', () => {
    // a-103 premium: 17.67 × 20% = 3.534 -> 3.53; net 14.14
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-103', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-premium-dairy')
    expect(r.lines[0].discount).toBe(3.53)
    expect(r.lines[0].net).toBe(14.14)
  })

  it('chain-only beverage threshold does NOT apply to an independent account', () => {
    // a-101, 07-22: water 9×5.49=49.41; bev15 -> 7.4115 -> 7.41; net 42.00 >= 40
    // but promo-chain-bev-thresh is chain-only -> no order promo; total 42.00
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 9 }], accountId: 'a-101', date: '2026-07-22' })
    expect(r.lines[0].net).toBe(42)
    expect(r.orderLevel.appliedPromoId).toBeNull()
    expect(r.orderLevel.discount).toBe(0)
    expect(r.total).toBe(42)
  })

  it('chain-only beverage threshold DOES apply to a chain account', () => {
    // same cart, a-102 (chain): beverage nets 42.00 >= 40 -> $5 off; total 37.00
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 9 }], accountId: 'a-102', date: '2026-07-22' })
    expect(r.orderLevel.appliedPromoId).toBe('promo-chain-bev-thresh')
    expect(r.orderLevel.discount).toBe(5)
    expect(r.total).toBe(37)
  })
})

describe('order threshold evaluates post-discount NETS (SPEC §3.3)', () => {
  it('snacks gross 52.65 >= 50 but nets 48.67 < 50 -> threshold does NOT qualify', () => {
    // trailmix 7×6.10=42.70 (no promo); choc 5×1.99=9.95, bogo floor(5/5)=1 group
    // -> 2 free -> 3.98 off -> net 5.97. Nets 42.70+5.97=48.67 < 50 -> no $6 off.
    const r = priceOrder({
      lines: [{ productId: 'p-trailmix', qty: 7 }, { productId: 'p-choc-bar', qty: 5 }],
      accountId: 'a-101', date: '2026-07-20',
    })
    expect(r.lines[1].appliedPromoId).toBe('promo-choc-bogo')
    expect(r.lines[1].discount).toBe(3.98)
    expect(r.subtotal).toBe(48.67)
    expect(r.orderLevel.appliedPromoId).toBeNull()
    expect(r.total).toBe(48.67)
  })

  it('qualifies at exactly minSubtotal (snack nets 50.00, >= is inclusive)', () => {
    // pretzel 4×3.35=13.40 + trailmix 6×6.10=36.60 -> snacks net exactly 50.00
    // >= 50 inclusive -> promo-snack-thresh $6; total 50.00-6=44.00
    const r = priceOrder({
      lines: [{ productId: 'p-pretzel', qty: 4 }, { productId: 'p-trailmix', qty: 6 }],
      accountId: 'a-101', date: '2026-07-20',
    })
    expect(r.subtotal).toBe(50)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.orderLevel.discount).toBe(6)
    expect(r.total).toBe(44)
  })
})
