// Reference implementation of the Shelf Audit, written strictly from SPEC.md
// §10 (rounding per §6). This is the judging source of truth — never share.
import { getAccounts, getVisits, type Visit } from '../data'

export interface AccountAudit {
  accountId: string
  weightedScore: number | null // §10.3, rounded per §6; null if no counted visits
  trend: 'up' | 'down' | 'flat' | null // §10.4; null if fewer than 2 counted visits
  daysSinceVisit: number | null // §10.5; null if no counted visits
  overdue: boolean // §10.5
  status: 'healthy' | 'watch' | 'critical' | 'unvisited' // §10.6
}

// Round to 2 decimal places, half-up (§6) — identical to the pricing engine's
// round2. The 1e-9 nudge compensates for binary doubles that sit a hair below
// an exact .xx5; it is far smaller than any distinction the spec requires.
function round2(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100
}

const MS_PER_DAY = 86_400_000

// §10.5: whole calendar days, date-only. YYYY-MM-DD strings parse as UTC
// midnight, so the difference is an exact multiple of MS_PER_DAY.
function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / MS_PER_DAY)
}

const WEIGHTS = [3, 2, 1] // §10.3: most recent visit weighs 3

export function auditAccounts(asOf: string): AccountAudit[] {
  // §10.1: asOf must match YYYY-MM-DD (a shape check — the spec pins no more).
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`Invalid date: ${asOf}`)

  // §10.2: counted = visits with date ≤ asOf (inclusive; ISO strings compare
  // correctly as calendar dates).
  const countedByAccount = new Map<string, Visit[]>()
  for (const visit of getVisits()) {
    if (visit.date > asOf) continue
    const list = countedByAccount.get(visit.accountId)
    if (list) list.push(visit)
    else countedByAccount.set(visit.accountId, [visit])
  }

  // §10.1: one entry per account in accounts.json, accountId ascending.
  return getAccounts()
    .map((account) => account.id)
    .sort()
    .map((accountId): AccountAudit => {
      // §10.2: most recent first — date descending, ties by id descending.
      const counted = (countedByAccount.get(accountId) ?? []).sort((a, b) => {
        if (a.date !== b.date) return a.date > b.date ? -1 : 1
        return a.id > b.id ? -1 : 1
      })

      if (counted.length === 0) {
        // §10.3–§10.6: no counted visits → all-null metrics, overdue, unvisited.
        return {
          accountId,
          weightedScore: null,
          trend: null,
          daysSinceVisit: null,
          overdue: true,
          status: 'unvisited',
        }
      }

      // §10.3: up to the 3 most recent with weights 3/2/1; the divisor is the
      // sum of the weights actually used (3 → 6, 2 → 5, 1 → 3).
      const recent = counted.slice(0, WEIGHTS.length)
      let weightedSum = 0
      let weightTotal = 0
      recent.forEach((visit, i) => {
        weightedSum += WEIGHTS[i] * visit.shelfScore
        weightTotal += WEIGHTS[i]
      })
      const weightedScore = round2(weightedSum / weightTotal)

      // §10.4: latest raw score vs the previous one; null below 2 visits.
      let trend: AccountAudit['trend'] = null
      if (counted.length >= 2) {
        const [s1, s2] = [counted[0].shelfScore, counted[1].shelfScore]
        trend = s1 > s2 ? 'up' : s1 < s2 ? 'down' : 'flat'
      }

      // §10.5: date-only whole days; strictly greater than 14 → overdue
      // (exactly 14 is NOT overdue).
      const daysSinceVisit = daysBetween(counted[0].date, asOf)
      const overdue = daysSinceVisit > 14

      // §10.6: boundaries decided on the ROUNDED score.
      const status = weightedScore < 2.5 ? 'critical' : weightedScore < 3.5 ? 'watch' : 'healthy'

      return { accountId, weightedScore, trend, daysSinceVisit, overdue, status }
    })
}
