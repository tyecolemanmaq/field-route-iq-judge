// HIDDEN CORE SUITE — Field Route IQ territory rollup (SPEC §12). Written
// strictly from SPEC.md. Part D reuses Part B (auditAccounts) and Part C
// (settleRoute → priceOrder), so every expected value below is the composition
// of already-judged module outputs; the settlement numbers reused here are the
// same hand-computed carts proven in the settlement core suite. 100% of this
// file is the qualification gate.
//
// Import paths are fixed by the injection contract: this folder is copied to
// <participant-repo>/src/territory/__judge__/ at judging time, so these tests
// exercise the PARTICIPANT'S rollupTerritory → their settleRoute, priceOrder
// and auditAccounts.
import { describe, expect, it } from 'vitest'
import { rollupTerritory } from '../rollup'

// Seed-data cheat sheet (src/data/*.json):
//   Routes: r-north-mon [a-101, a-102, a-103, a-104]
//           r-harbor-wed [a-105, a-106, a-104]
//           r-west-fri  [a-107, a-108, a-101]
//   Regions: a-101 North · a-102 North · a-103 East · a-104 East
//            a-105 South · a-106 South · a-107 West · a-108 West
//   Audit @ 2026-07-20 (weighted 3/2/1 most-recent-first, boundaries on rounded score):
//     a-101 watch 3.33 · a-102 healthy 4.6 · a-103 healthy 5 · a-104 critical 2
//     a-105 watch 2.6 · a-106 watch 3.4 · none overdue on 07-20

describe('§12.2 validation & error propagation', () => {
  it('propagates auditAccounts "Invalid date: <asOf>" for a malformed asOf', () => {
    expect(() => rollupTerritory({ asOf: '2026/07/20', date: '2026-07-20', routes: [] })).toThrow(
      /^Invalid date: 2026\/07\/20$/,
    )
  })

  it('propagates settleRoute "Unknown route: <id>" unchanged', () => {
    expect(() =>
      rollupTerritory({ asOf: '2026-07-20', date: '2026-07-20', routes: [{ routeId: 'r-nope', orders: [] }] }),
    ).toThrow(/^Unknown route: r-nope$/)
  })

  it('propagates settleRoute "Account not on route: <id>" unchanged', () => {
    // a-107 is a stop on r-west-fri, not r-north-mon.
    expect(() =>
      rollupTerritory({
        asOf: '2026-07-20',
        date: '2026-07-20',
        routes: [{ routeId: 'r-north-mon', orders: [{ accountId: 'a-107', lines: [{ productId: 'p-cola-12', qty: 1 }] }] }],
      }),
    ).toThrow(/^Account not on route: a-107$/)
  })

  it('propagates a priceOrder "Unknown product: <id>" from inside settlement', () => {
    expect(() =>
      rollupTerritory({
        asOf: '2026-07-20',
        date: '2026-07-20',
        routes: [{ routeId: 'r-north-mon', orders: [{ accountId: 'a-101', lines: [{ productId: 'p-nope', qty: 1 }] }] }],
      }),
    ).toThrow(/^Unknown product: p-nope$/)
  })
})

describe('§12.7 empty rollup', () => {
  it('rolls up zero routes: zero money, empty maps/lists, null top route, asOf/date echoed', () => {
    const r = rollupTerritory({ asOf: '2026-07-20', date: '2026-07-20', routes: [] })
    expect(r.asOf).toBe('2026-07-20')
    expect(r.date).toBe('2026-07-20')
    expect(r.routeCount).toBe(0)
    expect(r.netTotal).toBe(0)
    expect(r.commissionTotal).toBe(0)
    expect(r.perRoute).toEqual([])
    expect(r.promoUsage).toEqual({})
    expect(r.regions).toEqual([])
    expect(r.topRouteByNet).toBeNull()
    expect(r.overdueAccounts).toEqual([])
  })
})

describe('§12.3–§12.6 multi-route rollup', () => {
  // Two routes on 2026-07-20:
  //   r-north-mon: a-102 (water×9 + trailmix×9) + a-104 (energy×2)
  //     → settleRoute netTotal 103.22, commission 2.06,
  //       promoUsage {promo-bev15:2, promo-snack-thresh:1}, missed [a-101,a-103] (2)
  //   r-harbor-wed: a-105 (paper-tw×20) + a-106 (dish-soap×25)
  //     → settleRoute netTotal 272.05, commission 7.60, promoUsage {}, missed [a-104] (1)
  const input = {
    asOf: '2026-07-20',
    date: '2026-07-20',
    routes: [
      {
        routeId: 'r-north-mon',
        orders: [
          { accountId: 'a-102', lines: [{ productId: 'p-water-24', qty: 9 }, { productId: 'p-trailmix', qty: 9 }] },
          { accountId: 'a-104', lines: [{ productId: 'p-energy-4', qty: 2 }] },
        ],
      },
      {
        routeId: 'r-harbor-wed',
        orders: [
          { accountId: 'a-105', lines: [{ productId: 'p-paper-tw', qty: 20 }] },
          { accountId: 'a-106', lines: [{ productId: 'p-dish-soap', qty: 25 }] },
        ],
      },
    ],
  }

  it('§12.3 sums netTotal and commissionTotal across routes', () => {
    const r = rollupTerritory(input)
    expect(r.routeCount).toBe(2)
    expect(r.netTotal).toBe(375.27) // 103.22 + 272.05
    expect(r.commissionTotal).toBe(9.66) // 2.06 + 7.60
  })

  it('§12.3 emits perRoute sorted by routeId with stopsMissed counts', () => {
    const r = rollupTerritory(input)
    expect(r.perRoute).toEqual([
      { routeId: 'r-harbor-wed', netTotal: 272.05, commission: 7.6, stopsMissed: 1 },
      { routeId: 'r-north-mon', netTotal: 103.22, commission: 2.06, stopsMissed: 2 },
    ])
  })

  it('§12.4 merges promoUsage across settlements with keys sorted ascending', () => {
    const r = rollupTerritory(input)
    expect(Object.keys(r.promoUsage)).toEqual(['promo-bev15', 'promo-snack-thresh'])
    expect(r.promoUsage).toEqual({ 'promo-bev15': 2, 'promo-snack-thresh': 1 })
  })

  it('§12.5 groups territory accounts (all stops of both routes) by region', () => {
    // Territory accounts = {a-101,a-102,a-103,a-104} ∪ {a-105,a-106,a-104}
    //                    = a-101..a-106. Regions North/East/South (no West).
    const r = rollupTerritory(input)
    expect(r.regions).toEqual([
      { region: 'East', accounts: 2, healthy: 1, watch: 0, critical: 1, unvisited: 0, overdue: 0, avgWeightedScore: 3.5 },
      { region: 'North', accounts: 2, healthy: 1, watch: 1, critical: 0, unvisited: 0, overdue: 0, avgWeightedScore: 3.97 },
      { region: 'South', accounts: 2, healthy: 0, watch: 2, critical: 0, unvisited: 0, overdue: 0, avgWeightedScore: 3 },
    ])
  })

  it('§12.6 picks topRouteByNet and lists no overdue accounts on 2026-07-20', () => {
    const r = rollupTerritory(input)
    expect(r.topRouteByNet).toBe('r-harbor-wed') // 272.05 > 103.22
    expect(r.overdueAccounts).toEqual([])
  })
})

describe('§12.4/§12.6 single-route rollup crossing regions', () => {
  it('rolls up r-west-fri and reports its promo, top route, and split regions', () => {
    // r-west-fri stops [a-107, a-108, a-101]; orders a-101 (cola×3) + a-107 (milk×1).
    //   settleRoute netTotal 17.98 + 4.15 = 22.13, commission 0.44,
    //   promoUsage {promo-cola-bogo:1}, stopsMissed [a-108] (1).
    // Territory accounts {a-107,a-108,a-101}: West {a-107,a-108}, North {a-101}.
    const r = rollupTerritory({
      asOf: '2026-07-20',
      date: '2026-07-20',
      routes: [
        {
          routeId: 'r-west-fri',
          orders: [
            { accountId: 'a-101', lines: [{ productId: 'p-cola-12', qty: 3 }] },
            { accountId: 'a-107', lines: [{ productId: 'p-milk-gal', qty: 1 }] },
          ],
        },
      ],
    })
    expect(r.netTotal).toBe(22.13)
    expect(r.commissionTotal).toBe(0.44)
    expect(r.perRoute).toEqual([{ routeId: 'r-west-fri', netTotal: 22.13, commission: 0.44, stopsMissed: 1 }])
    expect(r.promoUsage).toEqual({ 'promo-cola-bogo': 1 })
    expect(r.topRouteByNet).toBe('r-west-fri')
    expect(r.regions).toEqual([
      { region: 'North', accounts: 1, healthy: 0, watch: 1, critical: 0, unvisited: 0, overdue: 0, avgWeightedScore: 3.33 },
      { region: 'West', accounts: 2, healthy: 1, watch: 1, critical: 0, unvisited: 0, overdue: 0, avgWeightedScore: 3.5 },
    ])
  })
})
