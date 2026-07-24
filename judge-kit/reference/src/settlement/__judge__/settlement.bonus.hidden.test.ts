// HIDDEN BONUS SUITE — settlement integration cases. Bonus tests never gate
// qualification; they only break cost ties on the leaderboard.
// All expected values hand-computed: Part A pricing by hand per cart, then the
// §11 aggregation (arithmetic in comments).
import { describe, expect, it } from 'vitest'
import { settleRoute } from '../settle'

describe('bonus: settlement integration', () => {
  it('pays 8% only on the portion of netTotal above 500 (tier 3)', () => {
    // r-north-mon, household-only carts (no promo on 07-20) so the arithmetic
    // is pure tiers:
    //   a-101: paper-tw qty 40 → gross/net 40 × 9.99 = 399.60
    //   a-102: paper-tw qty 30 → gross/net 30 × 9.99 = 299.70
    // netTotal 399.60 + 299.70 = 699.30
    // commission = 200 × 2% + 300 × 5% + (699.30 − 500) × 8%
    //            = 4.00 + 15.00 + 199.30 × 8%
    //            = 4.00 + 15.00 + 15.944 = 34.944 → 34.94
    // (flat 8% or top-rate-on-everything = 55.94; flat 2% = 13.99 — all wrong)
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-101', lines: [{ productId: 'p-paper-tw', qty: 40 }] },
        { accountId: 'a-102', lines: [{ productId: 'p-paper-tw', qty: 30 }] },
      ],
    })
    expect(r.netTotal).toBe(699.3)
    expect(r.commission).toBe(34.94)
    expect(r.perCategory).toEqual({ household: 699.3 })
    expect(r.promoUsage).toEqual({})
  })

  it('aggregates the same line promo and the same order promo across orders', () => {
    // r-north-mon, 2026-07-20 — two orders for a-102 (chain) plus one for a-104:
    //   each a-102 order: water qty 9 → gross 49.41; bev15 → 7.4115 → 7.41
    //   (hydration 10% → 4.941 → 4.94 loses); net 42.00 ≥ 40 → chain-bev-thresh
    //   $5 applies PER ORDER; order total 42.00 − 5 = 37.00
    //   a-104: water qty 4 → gross 21.96; bev15 → 3.294 → 3.29 (hydration
    //   2.196 → 2.20 loses); net 18.67; a-104 independent → no chain threshold
    // promoUsage: promo-bev15 = 3 (one per line, across orders);
    //             promo-chain-bev-thresh = 2 (one per order it applied to)
    // grossTotal 49.41 + 49.41 + 21.96 = 120.78
    // lineDiscountTotal 7.41 + 7.41 + 3.29 = 18.11; orderDiscountTotal 5 + 5 = 10
    // discountTotal 28.11; netTotal 37.00 + 37.00 + 18.67 = 92.67
    // perCategory beverages = line nets 42 + 42 + 18.67 = 102.67 (the $10 of
    // order-level discounts is NOT allocated — 102.67 ≠ netTotal)
    // commission 92.67 × 2% = 1.8534 → 1.85
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-102', lines: [{ productId: 'p-water-24', qty: 9 }] },
        { accountId: 'a-102', lines: [{ productId: 'p-water-24', qty: 9 }] },
        { accountId: 'a-104', lines: [{ productId: 'p-water-24', qty: 4 }] },
      ],
    })
    expect(r.promoUsage).toEqual({ 'promo-bev15': 3, 'promo-chain-bev-thresh': 2 })
    expect(r.grossTotal).toBe(120.78)
    expect(r.lineDiscountTotal).toBe(18.11)
    expect(r.orderDiscountTotal).toBe(10)
    expect(r.discountTotal).toBe(28.11)
    expect(r.netTotal).toBe(92.67)
    expect(r.perCategory).toEqual({ beverages: 102.67 })
    expect(r.commission).toBe(1.85)
    expect(r.stopsVisited).toEqual(['a-102', 'a-104'])
    expect(r.stopsMissed).toEqual(['a-101', 'a-103'])
  })

  it('evaluates stop membership per route (a-104 sits on two routes)', () => {
    // a-104 is a stop on BOTH r-north-mon and r-harbor-wed → valid on harbor;
    // a-102 is a stop on r-north-mon ONLY → rejected on harbor.
    expect(() =>
      settleRoute({
        routeId: 'r-harbor-wed',
        date: '2026-07-20',
        orders: [{ accountId: 'a-102', lines: [{ productId: 'p-cola-12', qty: 1 }] }],
      }),
    ).toThrow(/^Account not on route: a-102$/)

    // a-104 on harbor: choc qty 5 → gross 5 × 1.99 = 9.95; choc-bogo (buy3get2)
    // ⌊5/5⌋ = 1 group → 2 free → 3.98; net 5.97. snacks 5.97 < 50 → no threshold.
    // commission 5.97 × 2% = 0.1194 → 0.12
    // Harbor stop order is [a-105, a-106, a-104] → visited ['a-104'],
    // missed ['a-105', 'a-106'].
    const r = settleRoute({
      routeId: 'r-harbor-wed',
      date: '2026-07-20',
      orders: [{ accountId: 'a-104', lines: [{ productId: 'p-choc-bar', qty: 5 }] }],
    })
    expect(r.grossTotal).toBe(9.95)
    expect(r.lineDiscountTotal).toBe(3.98)
    expect(r.netTotal).toBe(5.97)
    expect(r.perCategory).toEqual({ snacks: 5.97 })
    expect(r.promoUsage).toEqual({ 'promo-choc-bogo': 1 })
    expect(r.commission).toBe(0.12)
    expect(r.stopsVisited).toEqual(['a-104'])
    expect(r.stopsMissed).toEqual(['a-105', 'a-106'])
  })

  it('surfaces the Part A tie-break in promoUsage (bev-alt beats bev15 on cola qty 2)', () => {
    // r-west-fri, a-107, cola qty 2 on 2026-07-20: gross 2 × 8.99 = 17.98.
    // cola-bogo needs a full group of 3 → discount 0 → not applicable (§5 r3).
    // bev15 and bev-alt BOTH give 17.98 × 15% = 2.697 → 2.70 — a tie; §5 rule 2:
    // earlier validFrom wins → bev-alt (06-15) beats bev15 (07-01).
    // promoUsage must be exactly { promo-bev-alt: 1 } — an engine that picks
    // bev15 (or counts both) is caught here through settlement.
    // net 17.98 − 2.70 = 15.28; commission 15.28 × 2% = 0.3056 → 0.31
    const r = settleRoute({
      routeId: 'r-west-fri',
      date: '2026-07-20',
      orders: [{ accountId: 'a-107', lines: [{ productId: 'p-cola-12', qty: 2 }] }],
    })
    expect(r.promoUsage).toEqual({ 'promo-bev-alt': 1 })
    expect(r.grossTotal).toBe(17.98)
    expect(r.lineDiscountTotal).toBe(2.7)
    expect(r.netTotal).toBe(15.28)
    expect(r.perCategory).toEqual({ beverages: 15.28 })
    expect(r.commission).toBe(0.31)
    expect(r.stopsVisited).toEqual(['a-107'])
    expect(r.stopsMissed).toEqual(['a-108', 'a-101'])
  })
})
