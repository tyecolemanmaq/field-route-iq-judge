
---

## 12. Part D — Territory Rollup (`src/territory/rollup.ts`)

> **New deliverable.** A fourth module is now required. It **reuses** Parts B and C:
> it must import `settleRoute` from `../settlement/settle` and `auditAccounts`
> from `../audit/shelfAudit` — it is judged against *your* modules, so the parts
> must agree. Scoring is a hidden suite written strictly from this section.

Regional managers need one end-of-week readout that rolls up the routes they run
(money, from settlement) and the health of the accounts they own (from the audit).

### 12.1 Signature & types

```ts
import type { CartLine } from '../pricing/engine'

export interface TerritoryRollupInput {
  asOf: string                 // YYYY-MM-DD — audit as-of date (§10)
  date: string                 // pricing date, passed through to settleRoute (§11)
  routes: Array<{
    routeId: string
    orders: Array<{ accountId: string; lines: CartLine[] }>
  }>
}

export interface RouteRollup {
  routeId: string
  netTotal: number             // settleRoute(...).netTotal
  commission: number           // settleRoute(...).commission
  stopsMissed: number          // settleRoute(...).stopsMissed.length
}

export interface RegionHealth {
  region: string
  accounts: number             // # of territory accounts in this region
  healthy: number
  watch: number
  critical: number
  unvisited: number
  overdue: number              // # of this region's territory accounts flagged overdue
  avgWeightedScore: number | null   // mean of non-null weightedScores, rounded §6; null if none
}

export interface TerritoryRollup {
  asOf: string
  date: string
  routeCount: number
  netTotal: number             // §12.3
  commissionTotal: number      // §12.3
  perRoute: RouteRollup[]      // §12.3
  promoUsage: Record<string, number>   // §12.4
  regions: RegionHealth[]      // §12.5
  topRouteByNet: string | null // §12.6
  overdueAccounts: string[]    // §12.6
}

export function rollupTerritory(input: TerritoryRollupInput): TerritoryRollup
```

### 12.2 Computation & error propagation

- Run the audit **once** via `auditAccounts(asOf)`. A malformed `asOf` (not
  `YYYY-MM-DD`) therefore surfaces as `Error("Invalid date: <asOf>")` — let it
  propagate unchanged.
- **Settle every route** in `input.routes`, in the given order, by calling
  `settleRoute({ routeId, date, orders })`. Any error it throws — `Unknown route`,
  `Account not on route`, or a pricing error such as `Unknown product` — **propagates
  unchanged**.
- The **territory accounts** are the set of stop `accountId`s of the included routes
  (read the routes via `getRoutes()`), **deduplicated** across routes. This set drives
  §12.5 and §12.6 — it includes every stop, whether or not that stop had an order.

### 12.3 Money rollup (all money rounded per §6, half-up 2dp)

- `netTotal` = round2( Σ each route settlement's `netTotal` ).
- `commissionTotal` = round2( Σ each route settlement's `commission` ).
- `routeCount` = `input.routes.length`.
- `perRoute` = one `RouteRollup` per route — `{ routeId, netTotal, commission,
  stopsMissed }` taken from that route's settlement (`stopsMissed` is the **count** of
  missed stops). Sorted by `routeId` **ascending**. (Settlement money is already 2dp;
  do not re-round the per-route values.)

### 12.4 Promotion usage (merged)

`promoUsage` merges every route settlement's `promoUsage` by **summing** the counts
per promo id across routes. Promos never applied are absent. Keys sorted **ascending**.

### 12.5 Region health

From the audit, take only the entries for **territory accounts** (§12.2) and group them
by the account's `region` (from `getAccounts()`). Emit one `RegionHealth` per region
that has ≥ 1 territory account (regions with none are **absent**):

- `accounts` = number of territory accounts in the region.
- `healthy` / `watch` / `critical` / `unvisited` = counts of those accounts by audit
  `status`.
- `overdue` = number of those accounts whose audit `overdue` is `true`.
- `avgWeightedScore` = round2( mean of the **non-null** `weightedScore` values among
  those accounts ); `null` if every one is null (e.g. all unvisited).

`regions` sorted by `region` **ascending**.

### 12.6 Rankings & recency

- `topRouteByNet` = the `routeId` whose settlement `netTotal` is **largest**. Tie-break:
  the lexicographically **smallest** `routeId`. `null` when `input.routes` is empty.
- `overdueAccounts` = the territory accounts whose audit `overdue` is `true`, sorted by
  `accountId` **ascending**.

### 12.7 Edge cases

- Empty `routes` → `routeCount` 0, `netTotal` 0, `commissionTotal` 0, `perRoute` `[]`,
  `promoUsage` `{}`, `regions` `[]` (no territory accounts), `topRouteByNet` `null`,
  `overdueAccounts` `[]`.
- `asOf` and `date` are echoed back verbatim in the result.
- `date` is only a pricing date for settlement; it does **not** affect the audit. `asOf`
  is only the audit date; it does **not** affect pricing.
