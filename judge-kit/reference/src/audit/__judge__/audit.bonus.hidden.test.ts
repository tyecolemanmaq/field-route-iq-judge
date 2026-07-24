// HIDDEN BONUS SUITE — shelf-audit interactions across asOf windows. Bonus
// tests never gate qualification; they only break cost ties on the leaderboard.
// All expected values hand-computed from src/data/visits.json (arithmetic in
// comments).
//
// Unreachable with this visit log (noted and skipped, not tested):
// - id-descending tie-break (§10.2): no account has two visits on the same
//   date, so the date-desc ordering is never tied.
// - 3-visit cap exclusion (§10.3): no account has more than 3 visits, so a
//   4th-most-recent visit can never exist to be excluded; the cap is
//   implemented but indistinguishable from "use all visits" on this data.
// - status boundaries at exactly 2.5 / 3.5 (§10.6): reachable rounded scores
//   are only 2, 2.6, 3, 3.33, 3.4, 4, 4.6, 5.
// (trend 'down'/'flat' became reachable when v-013/v-014 were added to the
// visit log — they are covered head-on in the core suite.)
import { describe, expect, it } from 'vitest'
import { auditAccounts } from '../shelfAudit'

describe('bonus: asOf-window interactions', () => {
  it('a-101 timeline: score, trend, status and overdue all evolve as asOf sweeps its history', () => {
    // Visits: 06-20:2, 06-29:3, 07-17:4.
    // asOf 06-25 → only 06-20:2 counted → 3·2/3 = 2 → critical; trend null; days 5
    // asOf 06-30 → 06-29:3, 06-20:2 → (3·3+2·2)/5 = 13/5 = 2.6 → watch; up; days 1
    // asOf 07-16 → same two visits, but 06-29 → 07-16 = 17 days → OVERDUE (still watch)
    // asOf 07-20 → all three → (3·4+2·3+1·2)/6 = 20/6 = 3.3333 → 3.33 → watch; up; days 3
    const at = (asOf: string) => auditAccounts(asOf).find((a) => a.accountId === 'a-101')
    expect(at('2026-06-25')).toEqual({
      accountId: 'a-101',
      weightedScore: 2,
      trend: null,
      daysSinceVisit: 5,
      overdue: false,
      status: 'critical',
    })
    expect(at('2026-06-30')).toEqual({
      accountId: 'a-101',
      weightedScore: 2.6,
      trend: 'up',
      daysSinceVisit: 1,
      overdue: false,
      status: 'watch',
    })
    expect(at('2026-07-16')).toEqual({
      accountId: 'a-101',
      weightedScore: 2.6,
      trend: 'up',
      daysSinceVisit: 17,
      overdue: true,
      status: 'watch',
    })
    expect(at('2026-07-20')).toEqual({
      accountId: 'a-101',
      weightedScore: 3.33,
      trend: 'up',
      daysSinceVisit: 3,
      overdue: false,
      status: 'watch',
    })
  })

  it('one new visit flips a-105 from critical + overdue to watch + current (07-17 → 07-18)', () => {
    // asOf 07-17 → only 07-01:2 counted → score 2 → critical; 07-01 → 07-17 = 16
    // days → overdue. asOf 07-18 → 07-18:3 lands: (3·3+2·2)/5 = 2.6 → watch;
    // trend up; days 0; not overdue. Every field changes at once.
    const before = auditAccounts('2026-07-17').find((a) => a.accountId === 'a-105')
    expect(before).toEqual({
      accountId: 'a-105',
      weightedScore: 2,
      trend: null,
      daysSinceVisit: 16,
      overdue: true,
      status: 'critical',
    })
    const after = auditAccounts('2026-07-18').find((a) => a.accountId === 'a-105')
    expect(after).toEqual({
      accountId: 'a-105',
      weightedScore: 2.6,
      trend: 'up',
      daysSinceVisit: 0,
      overdue: false,
      status: 'watch',
    })
  })

  it('before the first visit in the log every account is unvisited (asOf 2026-06-19)', () => {
    // Earliest visit is 06-20 → nothing counted for anyone: 8 entries, sorted,
    // all-null metrics, overdue true (null days → overdue per §10.5).
    const r = auditAccounts('2026-06-19')
    expect(r).toEqual(
      ['a-101', 'a-102', 'a-103', 'a-104', 'a-105', 'a-106', 'a-107', 'a-108'].map((accountId) => ({
        accountId,
        weightedScore: null,
        trend: null,
        daysSinceVisit: null,
        overdue: true,
        status: 'unvisited',
      })),
    )
  })

  it('a-103 boundary sweep: excluded → same-day → 14 days → 15 days', () => {
    // Single visit 07-06:5. asOf 07-05 → unvisited; 07-06 → days 0; 07-20 →
    // days 14 (NOT overdue); 07-21 → days 15 (overdue). Score and status are
    // 5/healthy whenever the visit counts — overdue is independent of status.
    const at = (asOf: string) => auditAccounts(asOf).find((a) => a.accountId === 'a-103')
    expect(at('2026-07-05')?.status).toBe('unvisited')
    expect(at('2026-07-05')?.overdue).toBe(true)
    expect(at('2026-07-06')).toEqual({
      accountId: 'a-103',
      weightedScore: 5,
      trend: null,
      daysSinceVisit: 0,
      overdue: false,
      status: 'healthy',
    })
    expect(at('2026-07-20')?.daysSinceVisit).toBe(14)
    expect(at('2026-07-20')?.overdue).toBe(false)
    expect(at('2026-07-21')?.daysSinceVisit).toBe(15)
    expect(at('2026-07-21')?.overdue).toBe(true)
    expect(at('2026-07-21')?.status).toBe('healthy')
  })
})
