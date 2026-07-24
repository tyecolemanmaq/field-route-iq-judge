// HIDDEN BONUS SUITE — Field Route IQ territory rollup (SPEC §12). Trickier
// edges beyond the qualification gate: the top-route tie-break, and the audit
// as-of date genuinely flowing through to change health/overdue. Written
// strictly from SPEC.md; values composed from the already-judged modules.
import { describe, expect, it } from 'vitest'
import { rollupTerritory } from '../rollup'

describe('§12.6 topRouteByNet tie-break', () => {
  it('breaks equal netTotals by smallest routeId lexicographically', () => {
    // Identical promo-free household carts (paper-tw×2 + dish-soap×3 = 28.65 net)
    // on two routes → equal netTotal 28.65. Tie-break: 'r-north-mon' < 'r-west-fri'.
    const r = rollupTerritory({
      asOf: '2026-07-20',
      date: '2026-07-20',
      routes: [
        {
          routeId: 'r-north-mon',
          orders: [{ accountId: 'a-101', lines: [{ productId: 'p-paper-tw', qty: 2 }, { productId: 'p-dish-soap', qty: 3 }] }],
        },
        {
          routeId: 'r-west-fri',
          orders: [{ accountId: 'a-107', lines: [{ productId: 'p-paper-tw', qty: 2 }, { productId: 'p-dish-soap', qty: 3 }] }],
        },
      ],
    })
    expect(r.netTotal).toBe(57.3) // 28.65 + 28.65
    expect(r.perRoute).toEqual([
      { routeId: 'r-north-mon', netTotal: 28.65, commission: 0.57, stopsMissed: 3 },
      { routeId: 'r-west-fri', netTotal: 28.65, commission: 0.57, stopsMissed: 2 },
    ])
    expect(r.topRouteByNet).toBe('r-north-mon')
  })
})

describe('§12.5/§12.6 asOf flows through to audit health', () => {
  it('reflects an earlier asOf: accounts not yet visited are unvisited & overdue', () => {
    // asOf 2026-07-05 (pricing date stays 2026-07-20). On r-north-mon the
    // territory accounts are a-101..a-104.
    //   a-103 (v-004 07-06) and a-104 (v-005 07-08, v-013 07-19) have NO counted
    //   visit ≤ 07-05 → both unvisited, overdue, avgWeightedScore null (East).
    //   a-101 counted [06-29 s3, 06-20 s2] → 2.6 watch; a-102 [06-29 s4] → 4 healthy
    //   → North avg 3.3, none overdue.
    const r = rollupTerritory({
      asOf: '2026-07-05',
      date: '2026-07-20',
      routes: [{ routeId: 'r-north-mon', orders: [{ accountId: 'a-101', lines: [{ productId: 'p-cola-12', qty: 3 }] }] }],
    })
    // Pricing still uses 2026-07-20, so the settlement is unchanged from that date.
    expect(r.netTotal).toBe(17.98)
    expect(r.promoUsage).toEqual({ 'promo-cola-bogo': 1 })
    expect(r.regions).toEqual([
      { region: 'East', accounts: 2, healthy: 0, watch: 0, critical: 0, unvisited: 2, overdue: 2, avgWeightedScore: null },
      { region: 'North', accounts: 2, healthy: 1, watch: 1, critical: 0, unvisited: 0, overdue: 0, avgWeightedScore: 3.3 },
    ])
    expect(r.overdueAccounts).toEqual(['a-103', 'a-104'])
  })
})
