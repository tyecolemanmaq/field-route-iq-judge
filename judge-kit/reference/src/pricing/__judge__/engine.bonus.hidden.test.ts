// HIDDEN BONUS SUITE — multi-rule interactions. Bonus tests never gate
// qualification; they only break cost ties on the leaderboard.
// All expected values hand-computed from the seed data (arithmetic in comments).
//
// Note: with this seed data the §7 "total clamped at 0" branch is unreachable —
// every threshold requires a category net ≥ 40 while the largest amountOff is 6,
// so subtotal always exceeds the order discount. See EXPECTED.md.
import { describe, expect, it } from 'vitest'
import { priceOrder } from '../engine'

describe('bonus: multi-rule interactions', () => {
  it('chain threshold lost when line discounts drag beverage nets below the minimum', () => {
    // a-102 (chain), 2026-07-22: water 8 × 5.49 = 43.92 gross — over 40 BEFORE
    // discounts. bev15 → 43.92 × 15% = 6.588 → 6.59 → net 37.33 < 40 →
    // chain-bev-thresh does NOT qualify. total 37.33
    const r = priceOrder({ lines: [{ productId: 'p-water-24', qty: 8 }], accountId: 'a-102', date: '2026-07-22' })
    expect(r.lines[0].discount).toBe(6.59)
    expect(r.lines[0].net).toBe(37.33)
    expect(r.orderLevel.appliedPromoId).toBeNull()
    expect(r.total).toBe(37.33)
  })

  it('bogo, two percent promos, and the chain threshold interact on one beverage cart', () => {
    // a-102 (chain), 2026-07-20 (hydration still active — its validTo day):
    // cola 5 × 8.99 = 44.95; bogo ⌊5/3⌋ = 1 → 8.99 off (15% = 6.7425 → 6.74 loses); net 35.96
    // energy 2 × 7.25 = 14.50; bev15 2.175 → 2.18 beats hydration 1.45; net 12.32
    // water 2 × 5.49 = 10.98; bev15 1.647 → 1.65 beats hydration 1.098 → 1.10; net 9.33
    // beverage nets 35.96 + 12.32 + 9.33 = 57.61 ≥ 40 → chain-bev-thresh $5
    // subtotal 57.61; total 52.61
    const r = priceOrder({
      lines: [
        { productId: 'p-cola-12', qty: 5 },
        { productId: 'p-energy-4', qty: 2 },
        { productId: 'p-water-24', qty: 2 },
      ],
      accountId: 'a-102',
      date: '2026-07-20',
    })
    expect(r.lines.map((l) => l.appliedPromoId)).toEqual(['promo-cola-bogo', 'promo-bev15', 'promo-bev15'])
    expect(r.lines.map((l) => l.discount)).toEqual([8.99, 2.18, 1.65])
    expect(r.subtotal).toBe(57.61)
    expect(r.orderLevel.appliedPromoId).toBe('promo-chain-bev-thresh')
    expect(r.total).toBe(52.61)
  })

  it('when thresholds in two categories qualify, only the larger amountOff applies', () => {
    // a-102 (chain), 2026-07-22:
    // trailmix 9 × 6.10 = 54.90 (snacks net ≥ 50 → snack-thresh $6; < 60 so no thresh2)
    // water 9 × 5.49 = 49.41; bev15 → 7.4115 → 7.41; net 42.00 (≥ 40 → chain-bev $5)
    // §5 rule 4: at most ONE order promo — $6 > $5 → snack-thresh wins.
    // subtotal 54.90 + 42.00 = 96.90; total 90.90
    const r = priceOrder({
      lines: [
        { productId: 'p-trailmix', qty: 9 },
        { productId: 'p-water-24', qty: 9 },
      ],
      accountId: 'a-102',
      date: '2026-07-22',
    })
    expect(r.subtotal).toBe(96.9)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.orderLevel.discount).toBe(6)
    expect(r.total).toBe(90.9)
  })

  it('prices a large mixed cart across every category for a premium account', () => {
    // a-103 (premium), 2026-07-20:
    // cola 7 × 8.99 = 62.93; bogo 2 free → 17.98 (15% = 9.4395 → 9.44 loses); net 44.95
    // water 3 × 5.49 = 16.47; bev15 2.4705 → 2.47 beats hydration 1.647 → 1.65; net 14.00
    // chips 4 × 4.79 = 19.16; no promo; net 19.16
    // choc 10 × 1.99 = 19.90; bogo ⌊10/5⌋ = 2 groups → 4 free → 7.96; net 11.94
    // trailmix 4 × 6.10 = 24.40; no promo; net 24.40
    // yogurt 2 × 5.89 = 11.78; premium-dairy 20% → 2.356 → 2.36; net 9.42
    // cheese 1 × 6.75; 20% → 1.35; net 5.40
    // paper towels 1 × 9.99; fall promo not started; net 9.99
    // snacks nets 19.16 + 11.94 + 24.40 = 55.50 ≥ 50 → snack-thresh $6 (< 60, no tie);
    // chain-bev-thresh ineligible (premium). subtotal 139.26; total 133.26
    const r = priceOrder({
      lines: [
        { productId: 'p-cola-12', qty: 7 },
        { productId: 'p-water-24', qty: 3 },
        { productId: 'p-chips-lg', qty: 4 },
        { productId: 'p-choc-bar', qty: 10 },
        { productId: 'p-trailmix', qty: 4 },
        { productId: 'p-yogurt-6', qty: 2 },
        { productId: 'p-cheese', qty: 1 },
        { productId: 'p-paper-tw', qty: 1 },
      ],
      accountId: 'a-103',
      date: '2026-07-20',
    })
    expect(r.lines.map((l) => l.net)).toEqual([44.95, 14.0, 19.16, 11.94, 24.4, 9.42, 5.4, 9.99])
    expect(r.subtotal).toBe(139.26)
    expect(r.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(r.total).toBe(133.26)
  })

  it('choc buy3get2 qty 9 → only one complete group → 2 free units', () => {
    // group size 3 + 2 = 5; ⌊9/5⌋ = 1 group → 2 free → 2 × 1.99 = 3.98
    // gross 9 × 1.99 = 17.91; net 13.93
    const r = priceOrder({ lines: [{ productId: 'p-choc-bar', qty: 9 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].appliedPromoId).toBe('promo-choc-bogo')
    expect(r.lines[0].discount).toBe(3.98)
    expect(r.lines[0].net).toBe(13.93)
  })

  it('choc buy3get2 qty 10 → two complete groups → 4 free units', () => {
    // ⌊10/5⌋ = 2 groups → 4 free → 4 × 1.99 = 7.96; gross 19.90; net 11.94
    const r = priceOrder({ lines: [{ productId: 'p-choc-bar', qty: 10 }], accountId: 'a-101', date: '2026-07-20' })
    expect(r.lines[0].discount).toBe(7.96)
    expect(r.lines[0].net).toBe(11.94)
  })

  it('adding a 5th chocolate bar triggers its bogo, loses the snack threshold, and RAISES the total', () => {
    // trailmix 7 × 6.10 = 42.70 in both carts.
    // qty 4 choc: no bogo group → net 7.96; snacks net 50.66 ≥ 50 → $6 off → total 44.66
    // qty 5 choc: bogo → net 5.97; snacks net 48.67 < 50 → no order promo → total 48.67
    // One more item, higher total: 48.67 > 44.66.
    const base = { accountId: 'a-101', date: '2026-07-20' }
    const four = priceOrder({ ...base, lines: [{ productId: 'p-trailmix', qty: 7 }, { productId: 'p-choc-bar', qty: 4 }] })
    const five = priceOrder({ ...base, lines: [{ productId: 'p-trailmix', qty: 7 }, { productId: 'p-choc-bar', qty: 5 }] })
    expect(four.orderLevel.appliedPromoId).toBe('promo-snack-thresh')
    expect(four.total).toBe(44.66)
    expect(five.orderLevel.appliedPromoId).toBeNull()
    expect(five.total).toBe(48.67)
    expect(five.total).toBeGreaterThan(four.total)
  })

  it('bogo is evaluated per cart line: splitting cola 3 into 2+1 lines loses the free unit', () => {
    // §3.2/§5 operate on lines. Combined qty 3 would give bogo 8.99 off, but split:
    // line 1 (qty 2): gross 17.98; bogo 0 → percent 2.697 → 2.70 (bev-alt tie-win); net 15.28
    // line 2 (qty 1): gross 8.99; bogo 0 → percent 1.3485 → 1.35 (bev-alt); net 7.64
    // subtotal 15.28 + 7.64 = 22.92 (vs 17.98 if bought as one line)
    const r = priceOrder({
      lines: [
        { productId: 'p-cola-12', qty: 2 },
        { productId: 'p-cola-12', qty: 1 },
      ],
      accountId: 'a-101',
      date: '2026-07-20',
    })
    expect(r.lines.map((l) => l.appliedPromoId)).toEqual(['promo-bev-alt', 'promo-bev-alt'])
    expect(r.lines.map((l) => l.discount)).toEqual([2.7, 1.35])
    expect(r.subtotal).toBe(22.92)
  })
})
