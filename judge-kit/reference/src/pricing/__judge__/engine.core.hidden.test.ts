// HIDDEN CORE SUITE — Field Route IQ pricing engine. Written strictly from
// SPEC.md; every expected value is hand-computed from the seed data (arithmetic
// shown above each assertion). 100% of this file is the qualification gate.
//
// Import paths are fixed by the injection contract: this folder is copied to
// <participant-repo>/src/pricing/__judge__/ at judging time.
import { describe, expect, it } from 'vitest'
import { priceOrder } from '../engine'

// Seed-data cheat sheet (src/data/*.json):
//   p-cola-12 8.99 bev | p-water-24 5.49 bev | p-energy-4 7.25 bev
//   p-chips-lg 4.79 snk | p-pretzel 3.35 snk | p-trailmix 6.10 snk | p-choc-bar 1.99 snk
//   p-yogurt-6 5.89 dairy | p-paper-tw 9.99 household
//   a-101 independent | a-102 chain | a-103 premium
//   promo-bev15        15% beverages          07-01..07-31
//   promo-bev-alt      15% [p-cola-12]        06-15..07-31
//   promo-cola-bogo    cola buy2get1          07-10..07-25
//   promo-hydration-10 10% [water, energy]    06-01..07-20
//   promo-june-snacks  25% snacks             06-01..06-30
//   promo-fall-household 30% household        08-01..08-31
//   promo-premium-dairy 20% dairy [premium]   07-15..07-22
//   promo-choc-bogo    choc buy3get2          07-01..07-31
//   promo-snack-thresh  snacks ≥50 → $6 off   07-01..08-31
//   promo-snack-thresh2 snacks ≥60 → $6 off   07-01..08-31
//   promo-chain-bev-thresh bev ≥40 → $5 off [chain] 07-01..07-31

describe('§3.1 percent_off', () => {
  it('applies a category-scoped percent promo to a matching line (15% off beverages)', () => {
    // 2026-07-25: hydration-10 expired (validTo 07-20), so water gets promo-bev15 only.
    // gross 4 × 5.49 = 21.96; 15% → 3.294 → rounds DOWN to 3.29; net 21.96 − 3.29 = 18.67
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 4 }], accountId: 'a-101', date: '2026-07-25' })
    expect(r.lines[0].gross).toBe(21.96)
    expect(r.lines[0].appliedPromoId).toBe('promo-bev15')
    expect(r.lines[0].discount).toBe(3.29)
    expect(r.lines[0].net).toBe(18.67)
    expect(r.subtotal).toBe(18.67)
    expect(r.total).toBe(18.67)
  })

  it('applies a productIds-scoped percent promo (hydration 10% on energy drinks in June)', () => {
    // 2026-06-20: only promo-hydration-10 is active on beverages (bev15 starts 07-01).
    // gross 2 × 7.25 = 14.50; 10% → 1.45; net 13.05
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-06-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-hydration-10')
    expect(r.lines[0].discount).toBe(1.45)
    expect(r.lines[0].net).toBe(13.05)
  })

  it('applies the same percent promo to multiple matching lines in one order', () => {
    // 2026-07-22 (hydration expired): promo-bev15 hits both beverage lines. §5 rule 6.
    // water: 2 × 5.49 = 10.98; 15% → 1.647 → 1.65; net 9.33
    // energy: 2 × 7.25 = 14.50; 15% → 2.175 → 2.18; net 12.32
    // subtotal 9.33 + 12.32 = 21.65 (bev net < 40, and a-101 not chain anyway)
    const r = priceOrder({
      lines: [
        { productId: 'p-water-24', qty: 2 },
        { productId: 'p-energy-4', qty: 2 },
      ],
      accountId: 'a-101',
      date: '2026-07-22',
    })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev15')
    expect(r.lines[0].discount).toBe(1.65)
    expect(r.lines[1].appliedPromoId).toBe('promo-bev15')
    expect(r.lines[1].discount).toBe(2.18)
    expect(r.subtotal).toBe(21.65)
    expect(r.total).toBe(21.65)
  })
})

describe('§3.2 bogo', () => {
  it('gives one free unit per complete buy2get1 group (cola qty 3)', () => {
    // gross 3 × 8.99 = 26.97; bogo ⌊3/3⌋ = 1 group → 1 free → 8.99 off
    // (beats the 15% promos: 26.97 × 15% = 4.0455 → 4.05); net 26.97 − 8.99 = 17.98
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(8.99)
    expect(r.lines[0].net).toBe(17.98)
  })

  it('repeats per complete group: buy2get1 with qty 7 → ⌊7/3⌋ = 2 free units', () => {
    // gross 7 × 8.99 = 62.93; 2 free → 17.98 off (15% would be 9.4395 → 9.44)
    // net 62.93 − 17.98 = 44.95
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 7 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(17.98)
    expect(r.lines[0].net).toBe(44.95)
  })

  it('yields no applied promo when qty is below one group and nothing else matches (choc qty 4)', () => {
    // choc buy3get2 needs 5 units; qty 4 → 0 discount → not applicable (§5 rule 3).
    // june-snacks 25% expired on 07-20 → no promo at all. gross 4 × 1.99 = 7.96
    const r = priceOrder({ lines: [{ productId: 'p-choc-bar', qty: 4 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].discount).toBe(0)
    expect(r.lines[0].net).toBe(7.96)
  })

  it('falls back to a percent promo when bogo computes 0 discount (cola qty 2)', () => {
    // cola qty 2 < group size 3 → bogo discount 0 → not applicable (§5 rule 3).
    // gross 17.98; 15% → 2.697 → rounds half-up to 2.70; net 15.28.
    // bev15 vs bev-alt tie at 2.70 → bev-alt wins (validFrom 06-15 < 07-01).
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 2 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
    expect(r.lines[0].discount).toBe(2.7)
    expect(r.lines[0].net).toBe(15.28)
  })
})

describe('§5 best-for-customer selection', () => {
  it('picks bogo over 15% when bogo saves more (cola qty 6: 17.98 vs 8.09)', () => {
    // gross 6 × 8.99 = 53.94; bogo ⌊6/3⌋ = 2 free → 17.98
    // 15% → 53.94 × 0.15 = 8.091 → 8.09 → bogo wins; net 35.96
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 6 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(17.98)
    expect(r.lines[0].net).toBe(35.96)
  })

  it('picks 15% over 10% when both percent promos match (energy on 2026-07-20)', () => {
    // 07-20 is hydration-10's validTo (still active, inclusive) but bev15 saves more:
    // gross 14.50; bev15 → 2.175 → 2.18 vs hydration → 1.45 → bev15 wins; net 12.32
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev15')
    expect(r.lines[0].discount).toBe(2.18)
    expect(r.lines[0].net).toBe(12.32)
  })

  it('breaks equal-discount ties by earlier validFrom (two 15% cola promos)', () => {
    // 2026-07-05: cola-bogo not active yet (starts 07-10). bev15 and bev-alt both
    // give 26.97 × 15% = 4.0455 → 4.05. bev-alt validFrom 06-15 < bev15 07-01 → bev-alt.
    // net 26.97 − 4.05 = 22.92
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-05' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
    expect(r.lines[0].discount).toBe(4.05)
    expect(r.lines[0].net).toBe(22.92)
  })

  it('breaks order-level ties by lexicographic id (both $6 snack thresholds qualify)', () => {
    // trailmix 10 × 6.10 = 61.00 net (no line promos on trailmix in July).
    // snack-thresh (≥50) and snack-thresh2 (≥60) both qualify, both $6 off,
    // same validFrom 07-01 → id tie-break: 'promo-snack-thresh' < 'promo-snack-thresh2'.
    // total 61.00 − 6 = 55.00
    const r = priceOrder({ lines: [{ productId: 'p-trailmix', qty: 10 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.subtotal).toBe(61)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.orderLevel.discount).toBe(6)
    expect(r.total).toBe(55)
  })
})

describe('§4 validity window (both endpoints inclusive)', () => {
  it('promo is active on its validFrom day (cola bogo on 2026-07-10)', () => {
    // bogo active from 07-10 inclusive → ⌊3/3⌋ = 1 free → 8.99 off (beats 4.05)
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-10' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(8.99)
  })

  it('promo is NOT active the day before validFrom (cola bogo on 2026-07-09)', () => {
    // bogo inactive → percent tie 4.0455 → 4.05 → bev-alt (earlier validFrom)
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-09' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
    expect(r.lines[0].discount).toBe(4.05)
  })

  it('promo is active on its validTo day (cola bogo on 2026-07-25)', () => {
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-25' })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(8.99)
  })

  it('promo is NOT active the day after validTo (cola bogo on 2026-07-26)', () => {
    const r = priceOrder({ lines: [{ productId: 'p-cola-12', qty: 3 }], accountId: 'a-101', date: '2026-07-26' })
    expect(r.lines[0].appliedPromoId).toBe('promo-bev-alt')
    expect(r.lines[0].discount).toBe(4.05)
  })

  it('hydration promo is active on its validFrom day 2026-06-01', () => {
    // Only hydration matches energy in June: 14.50 × 10% = 1.45
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-06-01' })
    expect(r.lines[0].appliedPromoId).toBe('promo-hydration-10')
    expect(r.lines[0].discount).toBe(1.45)
  })

  it('no promo applies the day before hydration validFrom (2026-05-31)', () => {
    // Nothing is active on beverages on 05-31 → gross = net = 14.50
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-05-31' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].discount).toBe(0)
    expect(r.lines[0].net).toBe(14.5)
  })

  it('ignores an expired promo (June snack sale on 2026-07-20)', () => {
    // june-snacks (validTo 06-30) is over → chips get nothing: 2 × 4.79 = 9.58
    const r = priceOrder({ lines: [{ productId: 'p-chips-lg', qty: 2 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].net).toBe(9.58)
  })

  it('ignores a future promo and returns a fully-null promo shape (fall household on 2026-07-20)', () => {
    // fall-household starts 08-01 → paper towels get nothing: 1 × 9.99 = 9.99
    const r = priceOrder({ lines: [{ productId: 'p-paper-tw', qty: 1 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0]).toEqual({
      productId: 'p-paper-tw',
      qty: 1,
      unitPrice: 9.99,
      gross: 9.99,
      appliedPromoId: null,
      discount: 0,
      net: 9.99,
    })
    expect(r.orderLevel).toEqual({ appliedPromoId: null, discount: 0 })
    expect(r.subtotal).toBe(9.99)
    expect(r.total).toBe(9.99)
  })
})

describe('§4 eligibleSegments', () => {
  it('segment-restricted promo applies to an eligible (premium) account', () => {
    // yogurt 3 × 5.89 = 17.67; premium-dairy 20% → 3.534 → 3.53; net 14.14
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-103', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-premium-dairy')
    expect(r.lines[0].discount).toBe(3.53)
    expect(r.lines[0].net).toBe(14.14)
  })

  it('segment-restricted promo is ignored for an ineligible (independent) account', () => {
    // Same cart, a-101 (independent) → no dairy promo → net = gross 17.67
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].net).toBe(17.67)
  })

  it('segment-restricted promo is active on its validTo day (premium dairy, 2026-07-22)', () => {
    // 17.67 × 20% = 3.534 → 3.53
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-103', date: '2026-07-22' })
    expect(r.lines[0].appliedPromoId).toBe('promo-premium-dairy')
    expect(r.lines[0].discount).toBe(3.53)
  })

  it('segment-restricted promo expires the day after validTo (premium dairy, 2026-07-23)', () => {
    const r = priceOrder({ lines: [{ productId: 'p-yogurt-6', qty: 3 }], accountId: 'a-103', date: '2026-07-23' })
    expect(r.lines[0].appliedPromoId).toBeNull()
    expect(r.lines[0].net).toBe(17.67)
  })

  it('chain-only order threshold applies for a chain account', () => {
    // 2026-07-22, a-102 (chain): water 9 × 5.49 = 49.41; bev15 → 7.4115 → 7.41;
    // net 42.00 ≥ 40 → chain-bev-thresh $5 off. total 42.00 − 5 = 37.00
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 9 }], accountId: 'a-102', date: '2026-07-22' })
    expect(r.lines[0].discount).toBe(7.41)
    expect(r.lines[0].net).toBe(42)
    expect(r.orderLevel.appliedPromoId).toBe('promo-chain-bev-thresh')
    expect(r.orderLevel.discount).toBe(5)
    expect(r.total).toBe(37)
  })

  it('chain-only order threshold is ignored for an independent account', () => {
    // Same cart, a-101: beverage net 42.00 ≥ 40 but segment not eligible → no order promo
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 9 }], accountId: 'a-101', date: '2026-07-22' })
    expect(r.orderLevel.appliedPromoId).toBeNull()
    expect(r.orderLevel.discount).toBe(0)
    expect(r.total).toBe(42)
  })
})

describe('§3.3 threshold (order-level)', () => {
  it('applies $6 off when snack nets exceed the $50 minimum', () => {
    // trailmix 9 × 6.10 = 54.90 (no line promos) → ≥ 50 → snack-thresh $6.
    // 54.90 < 60 → snack-thresh2 does not qualify. total 54.90 − 6 = 48.90
    const r = priceOrder({ lines: [{ productId: 'p-trailmix', qty: 9 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.subtotal).toBe(54.9)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.orderLevel.discount).toBe(6)
    expect(r.total).toBe(48.9)
  })

  it('qualifies at exactly minSubtotal (snack nets 50.00, inclusive ≥)', () => {
    // pretzel 4 × 3.35 = 13.40 + trailmix 6 × 6.10 = 36.60 → snacks net exactly 50.00.
    // ≥ 50 inclusive → snack-thresh $6; total 50.00 − 6 = 44.00
    const r = priceOrder({
      lines: [
        { productId: 'p-pretzel', qty: 4 },
        { productId: 'p-trailmix', qty: 6 },
      ],
      accountId: 'a-101',
      date: '2026-07-20',
    })
    expect(r.subtotal).toBe(50)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.total).toBe(44)
  })

  it('evaluates the threshold on post-line-discount nets, not gross', () => {
    // trailmix 7 × 6.10 = 42.70; choc 5 × 1.99 = 9.95 gross, bogo ⌊5/5⌋ = 1 group
    // → 2 free → 3.98 off → net 5.97. Snacks gross 52.65 ≥ 50 BUT nets
    // 42.70 + 5.97 = 48.67 < 50 → threshold does NOT qualify. total 48.67
    const r = priceOrder({
      lines: [
        { productId: 'p-trailmix', qty: 7 },
        { productId: 'p-choc-bar', qty: 5 },
      ],
      accountId: 'a-101',
      date: '2026-07-20',
    })
    expect(r.lines[1].appliedPromoId).toBe('promo-choc-bogo')
    expect(r.lines[1].discount).toBe(3.98)
    expect(r.subtotal).toBe(48.67)
    expect(r.orderLevel.appliedPromoId).toBeNull()
    expect(r.total).toBe(48.67)
  })

  it('stacks a line-level promo with an order-level promo (§5 rule 5)', () => {
    // a-102 (chain), 2026-07-22:
    // cola 6 × 8.99 = 53.94; bogo 2 free → 17.98 (beats 15% = 8.091 → 8.09); net 35.96
    // water 1 × 5.49 = 5.49; bev15 → 0.8235 → 0.82; net 4.67
    // beverage nets 35.96 + 4.67 = 40.63 ≥ 40 → chain-bev-thresh $5
    // subtotal 40.63; total 35.63
    const r = priceOrder({
      lines: [
        { productId: 'p-cola-12', qty: 6 },
        { productId: 'p-water-24', qty: 1 },
      ],
      accountId: 'a-102',
      date: '2026-07-22',
    })
    expect(r.lines[0].appliedPromoId).toBe('promo-cola-bogo')
    expect(r.lines[0].discount).toBe(17.98)
    expect(r.lines[1].appliedPromoId).toBe('promo-bev15')
    expect(r.lines[1].discount).toBe(0.82)
    expect(r.subtotal).toBe(40.63)
    expect(r.orderLevel.appliedPromoId).toBe('promo-chain-bev-thresh')
    expect(r.total).toBe(35.63)
  })
})

describe('§6 rounding', () => {
  it('rounds half-up: 25% of 6.70 = 1.675 → 1.68', () => {
    // 2026-06-15: june-snacks 25% on pretzels. gross 2 × 3.35 = 6.70;
    // 6.70 × 25% = 1.675 → half-up → 1.68; net 6.70 − 1.68 = 5.02
    const r = priceOrder({ lines: [{ productId: 'p-pretzel', qty: 2 }], accountId: 'a-101', date: '2026-06-15' })
    expect(r.lines[0].appliedPromoId).toBe('promo-june-snacks')
    expect(r.lines[0].discount).toBe(1.68)
    expect(r.lines[0].net).toBe(5.02)
  })

  it('rounds half-up: 15% of 14.50 = 2.175 → 2.18', () => {
    // 2026-07-22 (hydration expired): energy 2 × 7.25 = 14.50; bev15 → 2.175 → 2.18
    const r = priceOrder({ lines: [{ productId: 'p-energy-4', qty: 2 }], accountId: 'a-101', date: '2026-07-22' })
    expect(r.lines[0].discount).toBe(2.18)
    expect(r.lines[0].net).toBe(12.32)
  })

  it('rounds below half down: 15% of 21.96 = 3.294 → 3.29', () => {
    // water 4 × 5.49 = 21.96 on 2026-07-25 → bev15 3.294 → 3.29
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 4 }], accountId: 'a-101', date: '2026-07-25' })
    expect(r.lines[0].discount).toBe(3.29)
  })
})

describe('§7 edge cases', () => {
  it('prices an empty cart to zero with no promotions applied', () => {
    const r = priceOrder({ lines: [], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines).toEqual([])
    expect(r.orderLevel).toEqual({ appliedPromoId: null, discount: 0 })
    expect(r.subtotal).toBe(0)
    expect(r.total).toBe(0)
  })

  it('throws "Unknown product: <id>" for a product not in the catalog', () => {
    expect(() =>
      priceOrder({ lines: [{ productId: 'p-nope', qty: 1 }], accountId: 'a-101', date: '2026-07-20' }),
    ).toThrow(/^Unknown product: p-nope$/)
  })

  it('throws "Unknown account: <id>" for an account not in the book', () => {
    expect(() =>
      priceOrder({ lines: [{ productId: 'p-cola-12', qty: 1 }], accountId: 'a-999', date: '2026-07-20' }),
    ).toThrow(/^Unknown account: a-999$/)
  })

  it('throws "Invalid qty for <productId>" when qty is 0', () => {
    expect(() =>
      priceOrder({ lines: [{ productId: 'p-cola-12', qty: 0 }], accountId: 'a-101', date: '2026-07-20' }),
    ).toThrow(/^Invalid qty for p-cola-12$/)
  })

  it('throws "Invalid qty for <productId>" when qty is negative', () => {
    expect(() =>
      priceOrder({ lines: [{ productId: 'p-water-24', qty: -2 }], accountId: 'a-101', date: '2026-07-20' }),
    ).toThrow(/^Invalid qty for p-water-24$/)
  })

  it('throws "Invalid qty for <productId>" when qty is not an integer', () => {
    expect(() =>
      priceOrder({ lines: [{ productId: 'p-chips-lg', qty: 1.5 }], accountId: 'a-101', date: '2026-07-20' }),
    ).toThrow(/^Invalid qty for p-chips-lg$/)
  })
})
