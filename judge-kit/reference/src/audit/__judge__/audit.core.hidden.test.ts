// HIDDEN CORE SUITE — Field Route IQ shelf audit. Written strictly from
// SPEC.md §10; every expected value is hand-computed from src/data/visits.json
// (arithmetic shown above each assertion). 100% of this file is the
// qualification gate.
//
// Import paths are fixed by the injection contract: this folder is copied to
// <participant-repo>/src/audit/__judge__/ at judging time.
import { describe, expect, it } from 'vitest'
import { auditAccounts } from '../shelfAudit'

// Visit-log cheat sheet (src/data/visits.json — id, date, shelfScore):
//   a-101  v-011 06-20:2 | v-001 06-29:3 | v-009 07-17:4
//   a-102  v-002 06-29:4 | v-010 07-20:5
//   a-103  v-004 07-06:5
//   a-104  v-005 07-08:2 | v-013 07-19:2
//   a-105  v-003 07-01:2 | v-012 07-18:3
//   a-106  v-006 07-10:4 | v-014 07-19:3
//   a-107  v-007 07-13:3
//   a-108  v-008 07-15:4
// accounts.json holds exactly a-101 … a-108 (8 accounts). All dates are 2026.

describe('§10.1 shape & validation', () => {
  it('returns one audit per account, sorted by accountId ascending, all fields computed (asOf 2026-07-20)', () => {
    // a-101: 07-17:4, 06-29:3, 06-20:2 → (3·4+2·3+1·2)/6 = 20/6 = 3.3333 → 3.33 → watch; 4>3 up; days 3
    // a-102: 07-20:5, 06-29:4 → (3·5+2·4)/5 = 23/5 = 4.6 → healthy; 5>4 up; days 0
    // a-103: 07-06:5 → 3·5/3 = 5 → healthy; days 14 → NOT overdue (exactly 14)
    // a-104: 07-19:2, 07-08:2 → (3·2+2·2)/5 = 10/5 = 2 → critical; 2=2 flat; days 1
    // a-105: 07-18:3, 07-01:2 → (3·3+2·2)/5 = 13/5 = 2.6 → watch; 3>2 up; days 2
    // a-106: 07-19:3, 07-10:4 → (3·3+2·4)/5 = 17/5 = 3.4 → watch; 3<4 down; days 1
    // a-107: 07-13:3 → 3 → watch; days 7
    // a-108: 07-15:4 → 4 → healthy; days 5
    const r = auditAccounts('2026-07-20')
    expect(r).toEqual([
      { accountId: 'a-101', weightedScore: 3.33, trend: 'up', daysSinceVisit: 3, overdue: false, status: 'watch' },
      { accountId: 'a-102', weightedScore: 4.6, trend: 'up', daysSinceVisit: 0, overdue: false, status: 'healthy' },
      { accountId: 'a-103', weightedScore: 5, trend: null, daysSinceVisit: 14, overdue: false, status: 'healthy' },
      { accountId: 'a-104', weightedScore: 2, trend: 'flat', daysSinceVisit: 1, overdue: false, status: 'critical' },
      { accountId: 'a-105', weightedScore: 2.6, trend: 'up', daysSinceVisit: 2, overdue: false, status: 'watch' },
      { accountId: 'a-106', weightedScore: 3.4, trend: 'down', daysSinceVisit: 1, overdue: false, status: 'watch' },
      { accountId: 'a-107', weightedScore: 3, trend: null, daysSinceVisit: 7, overdue: false, status: 'watch' },
      { accountId: 'a-108', weightedScore: 4, trend: null, daysSinceVisit: 5, overdue: false, status: 'healthy' },
    ])
  })

  it('throws "Invalid date: <asOf>" for a non-padded date (2026-7-1)', () => {
    expect(() => auditAccounts('2026-7-1')).toThrow(/^Invalid date: 2026-7-1$/)
  })

  it('throws "Invalid date: <asOf>" for a slash-format date (07/20/2026)', () => {
    expect(() => auditAccounts('07/20/2026')).toThrow(/^Invalid date: 07\/20\/2026$/)
  })
})

describe('§10.2 counted visits & asOf cutoff', () => {
  it('excludes visits dated after asOf: a-103 is unvisited on 2026-07-05 (its only visit is 07-06)', () => {
    const a103 = auditAccounts('2026-07-05').find((a) => a.accountId === 'a-103')
    expect(a103).toEqual({
      accountId: 'a-103',
      weightedScore: null,
      trend: null,
      daysSinceVisit: null,
      overdue: true,
      status: 'unvisited',
    })
  })

  it('shrinks the window: a-101 on 2026-07-05 counts only its two June visits', () => {
    // Counted: 06-29:3, 06-20:2 (07-17 excluded) → (3·3+2·2)/5 = 13/5 = 2.6 → watch
    // days: 06-29 → 07-05 = 1 (to 06-30) + 5 = 6 (month boundary crossed)
    const a101 = auditAccounts('2026-07-05').find((a) => a.accountId === 'a-101')
    expect(a101).toEqual({
      accountId: 'a-101',
      weightedScore: 2.6,
      trend: 'up',
      daysSinceVisit: 6,
      overdue: false,
      status: 'watch',
    })
  })

  it('includes a visit dated exactly asOf (a-103 on 2026-07-06 → days 0)', () => {
    // date ≤ asOf is inclusive: 07-06 counts on 07-06 → 3·5/3 = 5; same day → 0
    const a103 = auditAccounts('2026-07-06').find((a) => a.accountId === 'a-103')
    expect(a103).toEqual({
      accountId: 'a-103',
      weightedScore: 5,
      trend: null,
      daysSinceVisit: 0,
      overdue: false,
      status: 'healthy',
    })
  })
})

describe('§10.3 weighted score', () => {
  it('weights the 3 most recent visits 3-2-1, most recent heaviest (a-101, asOf 2026-07-20)', () => {
    // Descending: 07-17:4, 06-29:3, 06-20:2 → (3·4+2·3+1·2)/6 = 20/6 = 3.3333 → 3.33
    // (Ascending order would give (3·2+2·3+1·4)/6 = 16/6 = 2.67 — wrong.)
    const a101 = auditAccounts('2026-07-20').find((a) => a.accountId === 'a-101')
    expect(a101?.weightedScore).toBe(3.33)
    expect(a101?.status).toBe('watch')
  })

  it('uses divisor 5 with exactly 2 counted visits (a-102, asOf 2026-07-20)', () => {
    // 07-20:5, 06-29:4 → (3·5+2·4)/5 = 23/5 = 4.6 (a fixed /6 would give 23/6 = 3.83)
    const a102 = auditAccounts('2026-07-20').find((a) => a.accountId === 'a-102')
    expect(a102?.weightedScore).toBe(4.6)
    expect(a102?.status).toBe('healthy')
  })

  it('uses divisor 3 with a single counted visit — score equals the shelfScore (a-103)', () => {
    // 3·5/3 = 5 (a fixed /6 would give 15/6 = 2.5 and misfile healthy as watch)
    const a103 = auditAccounts('2026-07-20').find((a) => a.accountId === 'a-103')
    expect(a103?.weightedScore).toBe(5)
    expect(a103?.status).toBe('healthy')
  })
})

describe('§10.4 trend', () => {
  it("is 'up' when the latest score beats the previous, null with fewer than 2 counted visits", () => {
    // a-101: latest 07-17:4 vs previous 06-29:3 → up (an ascending-sorted naive
    // implementation compares 2 vs 3 and reports 'down').
    // a-102: 5 vs 4 → up; a-105: 3 vs 2 → up. Single-visit accounts → null.
    const byId = new Map(auditAccounts('2026-07-20').map((a) => [a.accountId, a]))
    expect(byId.get('a-101')?.trend).toBe('up')
    expect(byId.get('a-102')?.trend).toBe('up')
    expect(byId.get('a-105')?.trend).toBe('up')
    expect(byId.get('a-103')?.trend).toBeNull()
    expect(byId.get('a-107')?.trend).toBeNull()
  })

  it("is 'down' when the latest score is lower (a-106: 07-19:3 vs 07-10:4)", () => {
    // asOf 07-20 → latest 3 < previous 4 → down (ascending order compares
    // 4 vs 3 and reports 'up'). asOf 07-18 → only 07-10 counted → null.
    expect(auditAccounts('2026-07-20').find((a) => a.accountId === 'a-106')?.trend).toBe('down')
    expect(auditAccounts('2026-07-18').find((a) => a.accountId === 'a-106')?.trend).toBeNull()
  })

  it("is 'flat' when the latest two scores are equal (a-104: 07-19:2 vs 07-08:2)", () => {
    // asOf 07-20 → 2 = 2 → flat. asOf 07-18 → only 07-08 counted → null.
    expect(auditAccounts('2026-07-20').find((a) => a.accountId === 'a-104')?.trend).toBe('flat')
    expect(auditAccounts('2026-07-18').find((a) => a.accountId === 'a-104')?.trend).toBeNull()
  })
})

describe('§10.5 recency & overdue', () => {
  it('counts whole calendar days from the latest counted visit to asOf (2026-07-20)', () => {
    // Latest visit per account: a-101 07-17 → 3 | a-104 07-19 → 1 (not 07-08!)
    // | a-106 07-19 → 1 | a-107 07-13 → 7 | a-108 07-15 → 5
    const byId = new Map(auditAccounts('2026-07-20').map((a) => [a.accountId, a]))
    expect(byId.get('a-101')?.daysSinceVisit).toBe(3)
    expect(byId.get('a-104')?.daysSinceVisit).toBe(1)
    expect(byId.get('a-106')?.daysSinceVisit).toBe(1)
    expect(byId.get('a-107')?.daysSinceVisit).toBe(7)
    expect(byId.get('a-108')?.daysSinceVisit).toBe(5)
  })

  it('exactly 14 days is NOT overdue; 15 is (a-103: 07-06 visit, asOf 07-20 vs 07-21)', () => {
    // 07-06 → 07-20 = 14 → false (strictly greater than 14 required)
    // 07-06 → 07-21 = 15 → true
    const at14 = auditAccounts('2026-07-20').find((a) => a.accountId === 'a-103')
    expect(at14?.daysSinceVisit).toBe(14)
    expect(at14?.overdue).toBe(false)
    const at15 = auditAccounts('2026-07-21').find((a) => a.accountId === 'a-103')
    expect(at15?.daysSinceVisit).toBe(15)
    expect(at15?.overdue).toBe(true)
  })

  it('an account with no counted visits is overdue with all-null metrics (a-108 on 2026-07-14)', () => {
    // a-108's only visit is 07-15 → excluded → null days → overdue true (§10.5)
    const a108 = auditAccounts('2026-07-14').find((a) => a.accountId === 'a-108')
    expect(a108).toEqual({
      accountId: 'a-108',
      weightedScore: null,
      trend: null,
      daysSinceVisit: null,
      overdue: true,
      status: 'unvisited',
    })
  })
})

describe('§10.6 status boundaries (on the rounded score)', () => {
  it('classifies every reachable score band at asOf 2026-07-20', () => {
    // a-104: 2 < 2.5 → critical
    // a-105: 2.6 → watch (≥ 2.5, so NOT critical)
    // a-101: 3.33 → watch (< 3.5, so NOT healthy)
    // a-106: 3.4 → watch (< 3.5 — the tightest reachable value under healthy)
    // a-102: 4.6 ≥ 3.5 → healthy
    // (Exactly 2.5 / 3.5 are unreachable with this visit log: the reachable
    // rounded scores are 2, 2.6, 3, 3.33, 3.4, 4, 4.6, 5 — see bonus notes.)
    const byId = new Map(auditAccounts('2026-07-20').map((a) => [a.accountId, a]))
    expect(byId.get('a-104')?.status).toBe('critical')
    expect(byId.get('a-105')?.status).toBe('watch')
    expect(byId.get('a-101')?.status).toBe('watch')
    expect(byId.get('a-106')?.status).toBe('watch')
    expect(byId.get('a-102')?.status).toBe('healthy')
  })

  it('a new lower visit drags a-106 from healthy to watch (3.4 < 3.5)', () => {
    // asOf 07-18 → only 07-10:4 counted → 3·4/3 = 4 → healthy; days 8
    // asOf 07-19 → 07-19:3, 07-10:4 → (3·3+2·4)/5 = 17/5 = 3.4 → watch; down; days 0
    const before = auditAccounts('2026-07-18').find((a) => a.accountId === 'a-106')
    expect(before).toEqual({
      accountId: 'a-106',
      weightedScore: 4,
      trend: null,
      daysSinceVisit: 8,
      overdue: false,
      status: 'healthy',
    })
    const after = auditAccounts('2026-07-19').find((a) => a.accountId === 'a-106')
    expect(after).toEqual({
      accountId: 'a-106',
      weightedScore: 3.4,
      trend: 'down',
      daysSinceVisit: 0,
      overdue: false,
      status: 'watch',
    })
  })
})
