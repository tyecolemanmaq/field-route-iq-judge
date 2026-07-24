# Brief B — src/audit/shelfAudit.ts

Export exactly:
```ts
export interface AccountAudit {
  accountId: string
  weightedScore: number | null
  trend: 'up' | 'down' | 'flat' | null
  daysSinceVisit: number | null
  overdue: boolean
  status: 'healthy' | 'watch' | 'critical' | 'unvisited'
}
export function auditAccounts(asOf: string): AccountAudit[]
```

Data: `import { getAccounts, getVisits } from '../data'` (the file sits at src/audit/,
data at src/data).

Rules:
- asOf must match /^\d{4}-\d{2}-\d{2}$/ else throw Error(`Invalid date: ${asOf}`).
- One entry PER account in accounts.json, sorted accountId ascending.
- Counted visits per account: visit.date <= asOf (inclusive, string compare).
  Sort most-recent-first: date DESC, then id DESC.
- weightedScore: up to 3 most recent with weights 3,2,1 (most recent = 3).
  round2( sum(weight*score) / sum(weights-used) ). 2 visits → /5; 1 visit → the score
  itself; 0 visits → null. round2 = v => Math.round((v + 1e-9)*100)/100.
- trend: needs >= 2 counted visits: latest > previous 'up'; < 'down'; == 'flat'; else null.
- daysSinceVisit: whole days from latest counted visit date to asOf, date-only UTC math
  (same day = 0); null if no visits.
- overdue: true iff daysSinceVisit is null OR > 14. Exactly 14 → NOT overdue.
- status from the ROUNDED weightedScore: null → 'unvisited'; < 2.5 → 'critical';
  < 3.5 → 'watch'; >= 3.5 → 'healthy'.
