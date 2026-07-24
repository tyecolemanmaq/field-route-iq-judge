// HIDDEN CORE SUITE — Field Route IQ route settlement (SPEC §11). Written
// strictly from SPEC.md; every expected value is hand-computed: Part A pricing
// rules applied by hand to each cart (arithmetic shown above each assertion),
// then the §11 aggregation. 100% of this file is the qualification gate.
//
// Import paths are fixed by the injection contract: this folder is copied to
// <participant-repo>/src/settlement/__judge__/ at judging time, so these tests
// exercise the PARTICIPANT'S settleRoute → the participant's own priceOrder.
import { describe, expect, it } from 'vitest'
import { settleRoute } from '../settle'

// Seed-data cheat sheet (src/data/*.json):
//   Routes: r-north-mon [a-101, a-102, a-103, a-104]
//           r-harbor-wed [a-105, a-106, a-104]
//           r-west-fri  [a-107, a-108, a-101]
//   p-cola-12 8.99 bev | p-water-24 5.49 bev | p-energy-4 7.25 bev
//   p-chips-lg 4.79 snk | p-pretzel 3.35 snk | p-trailmix 6.10 snk | p-choc-bar 1.99 snk
//   p-milk-gal 4.15 dairy | p-yogurt-6 5.89 dairy | p-cheese 6.75 dairy
//   p-paper-tw 9.99 household | p-dish-soap 2.89 household
//   a-101/104/107 independent | a-102/105/108 chain | a-103/106 premium
//   Promos active on 2026-07-20 (the date used throughout unless noted):
//     promo-bev15        15% beverages          07-01..07-31
//     promo-bev-alt      15% [p-cola-12]        06-15..07-31
//     promo-cola-bogo    cola buy2get1          07-10..07-25
//     promo-hydration-10 10% [water, energy]    06-01..07-20 (validTo day — active)
//     promo-choc-bogo    choc buy3get2          07-01..07-31
//     promo-premium-dairy 20% dairy [premium]   07-15..07-22
//     promo-snack-thresh  snacks ≥50 → $6 off   07-01..08-31
//     promo-snack-thresh2 snacks ≥60 → $6 off   07-01..08-31
//     promo-chain-bev-thresh bev ≥40 → $5 off [chain] 07-01..07-31
//   NOT active on 07-20: promo-june-snacks (ended 06-30), promo-fall-household
//   (starts 08-01) → household products have NO promo, and no household threshold exists.

describe('§11.2 validation & pricing', () => {
  it('throws "Unknown route: <id>" for a route not in routes.json', () => {
    expect(() => settleRoute({ routeId: 'r-nope', date: '2026-07-20', orders: [] })).toThrow(
      /^Unknown route: r-nope$/,
    )
  })

  it('throws "Account not on route: <id>" when an order\'s account is not a stop', () => {
    // a-107 exists (Maple Ave Pantry) but is a stop on r-west-fri, not r-north-mon.
    expect(() =>
      settleRoute({
        routeId: 'r-north-mon',
        date: '2026-07-20',
        orders: [{ accountId: 'a-107', lines: [{ productId: 'p-cola-12', qty: 1 }] }],
      }),
    ).toThrow(/^Account not on route: a-107$/)
  })

  it('propagates priceOrder errors unchanged (unknown product inside an order)', () => {
    // a-101 IS on r-north-mon, so route validation passes; pricing then throws.
    expect(() =>
      settleRoute({
        routeId: 'r-north-mon',
        date: '2026-07-20',
        orders: [{ accountId: 'a-101', lines: [{ productId: 'p-nope', qty: 1 }] }],
      }),
    ).toThrow(/^Unknown product: p-nope$/)
  })

  it('settles an empty orders array: zero totals, empty maps, every stop missed', () => {
    const r = settleRoute({ routeId: 'r-north-mon', date: '2026-07-20', orders: [] })
    expect(r.routeId).toBe('r-north-mon')
    expect(r.date).toBe('2026-07-20')
    expect(r.grossTotal).toBe(0)
    expect(r.lineDiscountTotal).toBe(0)
    expect(r.orderDiscountTotal).toBe(0)
    expect(r.discountTotal).toBe(0)
    expect(r.netTotal).toBe(0)
    expect(r.perCategory).toEqual({})
    expect(r.promoUsage).toEqual({})
    expect(r.commission).toBe(0)
    expect(r.stopsVisited).toEqual([])
    expect(r.stopsMissed).toEqual(['a-101', 'a-102', 'a-103', 'a-104'])
  })
})

describe('§11.3 money totals', () => {
  it('settles a single promo-free order (household on 2026-07-20)', () => {
    // a-101 (independent). Household has no active promo on 07-20 and no
    // household threshold exists, so nets = grosses.
    // paper-tw: 2 × 9.99 = 19.98; dish-soap: 3 × 2.89 = 8.67
    // order: subtotal 28.65, no order promo, total 28.65
    // grossTotal 28.65; all discounts 0; netTotal 28.65
    // commission (tier 1 only): 28.65 × 2% = 0.573 → 0.57
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        {
          accountId: 'a-101',
          lines: [
            { productId: 'p-paper-tw', qty: 2 },
            { productId: 'p-dish-soap', qty: 3 },
          ],
        },
      ],
    })
    expect(r.grossTotal).toBe(28.65)
    expect(r.lineDiscountTotal).toBe(0)
    expect(r.orderDiscountTotal).toBe(0)
    expect(r.discountTotal).toBe(0)
    expect(r.netTotal).toBe(28.65)
    expect(r.perCategory).toEqual({ household: 28.65 })
    expect(r.promoUsage).toEqual({})
    expect(r.commission).toBe(0.57)
    expect(r.stopsVisited).toEqual(['a-101'])
    expect(r.stopsMissed).toEqual(['a-102', 'a-103', 'a-104'])
  })

  it('aggregates an order with a line-level promo (cola bogo)', () => {
    // a-101, cola qty 3: gross 3 × 8.99 = 26.97.
    // Candidates: cola-bogo ⌊3/3⌋ = 1 free → 8.99; bev15/bev-alt 15% → 4.0455 → 4.05.
    // 8.99 wins → promo-cola-bogo; net 26.97 − 8.99 = 17.98.
    // No order threshold (bev net 17.98 < 40, and a-101 is not chain anyway).
    // grossTotal 26.97; lineDiscountTotal 8.99; discountTotal 8.99; netTotal 17.98
    // commission 17.98 × 2% = 0.3596 → 0.36
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [{ accountId: 'a-101', lines: [{ productId: 'p-cola-12', qty: 3 }] }],
    })
    expect(r.grossTotal).toBe(26.97)
    expect(r.lineDiscountTotal).toBe(8.99)
    expect(r.orderDiscountTotal).toBe(0)
    expect(r.discountTotal).toBe(8.99)
    expect(r.netTotal).toBe(17.98)
    expect(r.perCategory).toEqual({ beverages: 17.98 })
    expect(r.promoUsage).toEqual({ 'promo-cola-bogo': 1 })
    expect(r.commission).toBe(0.36)
  })

  it('books an order-level threshold in orderDiscountTotal without reducing perCategory', () => {
    // a-101, trailmix qty 9: gross 9 × 6.10 = 54.90; no line promo in July → net 54.90.
    // snacks net 54.90 ≥ 50 → snack-thresh $6 (< 60, so thresh2 does not qualify).
    // order total 54.90 − 6 = 48.90.
    // grossTotal 54.90; lineDiscountTotal 0; orderDiscountTotal 6; discountTotal 6
    // netTotal 48.90 — but perCategory.snacks stays 54.90 (§11.4: order-level
    // discounts are NOT allocated to categories).
    // commission 48.90 × 2% = 0.978 → 0.98
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [{ accountId: 'a-101', lines: [{ productId: 'p-trailmix', qty: 9 }] }],
    })
    expect(r.grossTotal).toBe(54.9)
    expect(r.lineDiscountTotal).toBe(0)
    expect(r.orderDiscountTotal).toBe(6)
    expect(r.discountTotal).toBe(6)
    expect(r.netTotal).toBe(48.9)
    expect(r.perCategory).toEqual({ snacks: 54.9 })
    expect(r.promoUsage).toEqual({ 'promo-snack-thresh': 1 })
    expect(r.commission).toBe(0.98)
  })

  it('keeps gross/discount/net consistent across a mixed multi-order settlement', () => {
    // Order 1 — a-102 (chain): water qty 9 + trailmix qty 9.
    //   water: gross 9 × 5.49 = 49.41; bev15 → 7.4115 → 7.41 (hydration 10% →
    //   4.941 → 4.94 loses); net 42.00
    //   trailmix: gross 54.90; no line promo; net 54.90
    //   thresholds: bev nets 42.00 ≥ 40 → chain-bev $5 qualifies AND snack nets
    //   54.90 ≥ 50 → snack-thresh $6 qualifies; §5 rule 4 picks ONE — $6 > $5 →
    //   promo-snack-thresh only. subtotal 96.90; total 90.90
    // Order 2 — a-104 (independent): energy qty 2.
    //   gross 2 × 7.25 = 14.50; bev15 → 2.175 → half-up 2.18 (hydration 1.45
    //   loses); net 12.32. No threshold. total 12.32
    // grossTotal 49.41 + 54.90 + 14.50 = 118.81
    // lineDiscountTotal 7.41 + 2.18 = 9.59; orderDiscountTotal 6 → discountTotal 15.59
    // netTotal 90.90 + 12.32 = 103.22 (= grossTotal − discountTotal, consistency check)
    // perCategory: beverages 42.00 + 12.32 = 54.32; snacks 54.90 (unreduced)
    // promoUsage: bev15 ×2 lines, snack-thresh ×1 — chain-bev-thresh QUALIFIED
    // but was not applied, so it must be absent.
    // commission 103.22 × 2% = 2.0644 → 2.06
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        {
          accountId: 'a-102',
          lines: [
            { productId: 'p-water-24', qty: 9 },
            { productId: 'p-trailmix', qty: 9 },
          ],
        },
        { accountId: 'a-104', lines: [{ productId: 'p-energy-4', qty: 2 }] },
      ],
    })
    expect(r.grossTotal).toBe(118.81)
    expect(r.lineDiscountTotal).toBe(9.59)
    expect(r.orderDiscountTotal).toBe(6)
    expect(r.discountTotal).toBe(15.59)
    expect(r.netTotal).toBe(103.22)
    expect(r.perCategory).toEqual({ beverages: 54.32, snacks: 54.9 })
    expect(r.promoUsage).toEqual({ 'promo-bev15': 2, 'promo-snack-thresh': 1 })
    expect(r.commission).toBe(2.06)
    expect(r.stopsVisited).toEqual(['a-102', 'a-104'])
    expect(r.stopsMissed).toEqual(['a-101', 'a-103'])
  })
})

describe('§11.4 perCategory', () => {
  it('sorts category keys ascending and omits categories with no lines', () => {
    // a-101, one order, lines deliberately in reverse-category order
    // (household, snacks, beverages) so insertion order ≠ sorted order:
    //   paper-tw: 1 × 9.99, no promo → net 9.99
    //   pretzel: 1 × 3.35, no promo (june-snacks expired) → net 3.35
    //   water: 1 × 5.49; bev15 → 0.8235 → 0.82 (hydration 0.549 → 0.55 loses); net 4.67
    // perCategory keys MUST be ['beverages', 'household', 'snacks'];
    // dairy is absent (no dairy lines), not 0.
    // grossTotal 9.99 + 3.35 + 5.49 = 18.83; netTotal 9.99 + 3.35 + 4.67 = 18.01
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        {
          accountId: 'a-101',
          lines: [
            { productId: 'p-paper-tw', qty: 1 },
            { productId: 'p-pretzel', qty: 1 },
            { productId: 'p-water-24', qty: 1 },
          ],
        },
      ],
    })
    expect(Object.keys(r.perCategory)).toEqual(['beverages', 'household', 'snacks'])
    expect(r.perCategory).toEqual({ beverages: 4.67, household: 9.99, snacks: 3.35 })
    expect(r.grossTotal).toBe(18.83)
    expect(r.netTotal).toBe(18.01)
  })
})

describe('§11.5 promoUsage', () => {
  it('sorts promo keys ascending regardless of application order', () => {
    // Orders arranged so promos APPLY in non-lexicographic order:
    // order 1 — a-103 (premium): yogurt qty 2 → premium-dairy 20%:
    //   gross 2 × 5.89 = 11.78; 20% → 2.356 → 2.36; net 9.42
    // order 2 — a-101: cola qty 3 → cola-bogo 8.99 (beats 15% = 4.05); net 17.98
    // Applied order: premium-dairy then cola-bogo; sorted keys:
    // 'promo-cola-bogo' < 'promo-premium-dairy'.
    // netTotal 9.42 + 17.98 = 27.40; commission 27.40 × 2% = 0.548 → 0.55
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-103', lines: [{ productId: 'p-yogurt-6', qty: 2 }] },
        { accountId: 'a-101', lines: [{ productId: 'p-cola-12', qty: 3 }] },
      ],
    })
    expect(Object.keys(r.promoUsage)).toEqual(['promo-cola-bogo', 'promo-premium-dairy'])
    expect(r.promoUsage).toEqual({ 'promo-cola-bogo': 1, 'promo-premium-dairy': 1 })
    expect(r.netTotal).toBe(27.4)
    expect(r.commission).toBe(0.55)
    // stopsVisited is route order (a-101 before a-103) despite submission order.
    expect(r.stopsVisited).toEqual(['a-101', 'a-103'])
  })
})

describe('§11.6 commission (marginal tiers)', () => {
  it('pays 2% on the first 200 and 5% only on the tier-2 portion', () => {
    // r-harbor-wed [a-105, a-106, a-104] — household carts keep pricing trivial
    // (no household promo on 07-20), so the tiers carry the whole test:
    //   a-105: paper-tw qty 20 → gross/net 20 × 9.99 = 199.80
    //   a-106: dish-soap qty 25 → gross/net 25 × 2.89 = 72.25
    // netTotal 199.80 + 72.25 = 272.05
    // commission = 200 × 2% + (272.05 − 200) × 5% = 4.00 + 72.05 × 5%
    //            = 4.00 + 3.6025 = 7.6025 → 7.60
    // (flat 2% = 5.44 and flat 5% = 13.60 are both wrong readings)
    const r = settleRoute({
      routeId: 'r-harbor-wed',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-105', lines: [{ productId: 'p-paper-tw', qty: 20 }] },
        { accountId: 'a-106', lines: [{ productId: 'p-dish-soap', qty: 25 }] },
      ],
    })
    expect(r.grossTotal).toBe(272.05)
    expect(r.netTotal).toBe(272.05)
    expect(r.perCategory).toEqual({ household: 272.05 })
    expect(r.commission).toBe(7.6)
    expect(r.stopsVisited).toEqual(['a-105', 'a-106'])
    expect(r.stopsMissed).toEqual(['a-104'])
  })
})

describe('§11.7 stops', () => {
  it('lists a stop once in stopsVisited even with two orders for it', () => {
    // r-north-mon; TWO orders for a-103 (allowed per §11.2) plus one for a-101:
    //   a-103 order 1: yogurt qty 2 → 11.78 gross; premium-dairy 20% → 2.36; net 9.42
    //   a-103 order 2: cheese qty 1 → 6.75 gross; 20% → 1.35 exactly; net 5.40
    //   a-101: pretzel qty 2 → 6.70 gross; no promo; net 6.70
    // grossTotal 11.78 + 6.75 + 6.70 = 25.23; lineDiscountTotal 2.36 + 1.35 = 3.71
    // netTotal 9.42 + 5.40 + 6.70 = 21.52
    // perCategory: dairy 9.42 + 5.40 = 14.82; snacks 6.70
    // promoUsage: premium-dairy counted once per LINE → 2
    // commission 21.52 × 2% = 0.4304 → 0.43
    // stopsVisited: a-103 deduped, route order → ['a-101', 'a-103']
    const r = settleRoute({
      routeId: 'r-north-mon',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-103', lines: [{ productId: 'p-yogurt-6', qty: 2 }] },
        { accountId: 'a-103', lines: [{ productId: 'p-cheese', qty: 1 }] },
        { accountId: 'a-101', lines: [{ productId: 'p-pretzel', qty: 2 }] },
      ],
    })
    expect(r.grossTotal).toBe(25.23)
    expect(r.lineDiscountTotal).toBe(3.71)
    expect(r.netTotal).toBe(21.52)
    expect(r.perCategory).toEqual({ dairy: 14.82, snacks: 6.7 })
    expect(r.promoUsage).toEqual({ 'promo-premium-dairy': 2 })
    expect(r.commission).toBe(0.43)
    expect(r.stopsVisited).toEqual(['a-101', 'a-103'])
    expect(r.stopsMissed).toEqual(['a-102', 'a-104'])
  })

  it('orders stopsVisited/stopsMissed by route stop position, not submission or id', () => {
    // r-west-fri stops are [a-107, a-108, a-101]; orders submitted a-101 FIRST.
    //   a-101: choc-bar qty 1 → gross 1.99; choc-bogo needs a full group of 5 →
    //   discount 0 → not applicable (§5 rule 3); no other snack promo → net 1.99
    //   a-107: milk qty 1 → gross 4.15; premium-dairy is premium-only and a-107
    //   is independent → no promo → net 4.15
    // Route order puts a-107 before a-101 (lexicographic would put a-101 first,
    // submission order would too — both wrong).
    // netTotal 1.99 + 4.15 = 6.14; commission 6.14 × 2% = 0.1228 → 0.12
    const r = settleRoute({
      routeId: 'r-west-fri',
      date: '2026-07-20',
      orders: [
        { accountId: 'a-101', lines: [{ productId: 'p-choc-bar', qty: 1 }] },
        { accountId: 'a-107', lines: [{ productId: 'p-milk-gal', qty: 1 }] },
      ],
    })
    expect(r.stopsVisited).toEqual(['a-107', 'a-101'])
    expect(r.stopsMissed).toEqual(['a-108'])
    expect(r.grossTotal).toBe(6.14)
    expect(r.netTotal).toBe(6.14)
    expect(r.perCategory).toEqual({ dairy: 4.15, snacks: 1.99 })
    expect(r.promoUsage).toEqual({})
    expect(r.commission).toBe(0.12)
  })
})
