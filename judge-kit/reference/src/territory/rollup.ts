// Reference implementation of Territory Rollup, written strictly from
// SPEC.md §12. This is the judging source of truth — never share.
//
// Part D reuses Part B (auditAccounts) and Part C (settleRoute, which itself
// reuses Part A priceOrder): a correct rollup requires all three to agree.
import { getAccounts, getRoutes } from '../data'
import { auditAccounts } from '../audit/shelfAudit'
import { settleRoute } from '../settlement/settle'
import type { CartLine } from '../pricing/engine'

export interface TerritoryRollupInput {
  asOf: string // YYYY-MM-DD — audit as-of date (§10)
  date: string // pricing date, passed through to settleRoute (§11)
  routes: Array<{
    routeId: string
    orders: Array<{ accountId: string; lines: CartLine[] }>
  }>
}

export interface RouteRollup {
  routeId: string
  netTotal: number // settleRoute(...).netTotal
  commission: number // settleRoute(...).commission
  stopsMissed: number // settleRoute(...).stopsMissed.length
}

export interface RegionHealth {
  region: string
  accounts: number // # of territory accounts in this region
  healthy: number
  watch: number
  critical: number
  unvisited: number
  overdue: number // # of this region's territory accounts flagged overdue (§10.5)
  avgWeightedScore: number | null // mean of non-null weightedScores, round2; null if none
}

export interface TerritoryRollup {
  asOf: string
  date: string
  routeCount: number
  netTotal: number // round2(Σ route netTotals) §12.3
  commissionTotal: number // round2(Σ route commissions) §12.3
  perRoute: RouteRollup[] // sorted by routeId ascending §12.3
  promoUsage: Record<string, number> // merged across settlements, keys sorted ascending §12.4
  regions: RegionHealth[] // territory accounts grouped by region, sorted ascending §12.5
  topRouteByNet: string | null // largest netTotal; tie-break smallest routeId; null if no routes §12.6
  overdueAccounts: string[] // territory accounts flagged overdue, accountId ascending §12.6
}

// Round to 2 decimal places, half-up (§6) — same helper as the other modules.
function round2(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100
}

export function rollupTerritory(input: TerritoryRollupInput): TerritoryRollup {
  // §12.2: audit runs once; a malformed asOf propagates "Invalid date: <asOf>".
  const audits = auditAccounts(input.asOf)

  // §12.2: settle every route in the given order; settleRoute errors propagate
  // unchanged (Unknown route / Account not on route / Unknown product ...).
  const settled = input.routes.map((r) =>
    settleRoute({ routeId: r.routeId, date: input.date, orders: r.orders }),
  )

  // §12.3: money totals and per-route rollup (settlement values are already 2dp).
  const netTotal = round2(settled.reduce((sum, s) => sum + s.netTotal, 0))
  const commissionTotal = round2(settled.reduce((sum, s) => sum + s.commission, 0))
  const perRoute: RouteRollup[] = settled
    .map((s) => ({
      routeId: s.routeId,
      netTotal: s.netTotal,
      commission: s.commission,
      stopsMissed: s.stopsMissed.length,
    }))
    .sort((a, b) => (a.routeId < b.routeId ? -1 : a.routeId > b.routeId ? 1 : 0))

  // §12.4: merge promoUsage across settlements; keys sorted ascending.
  const usage = new Map<string, number>()
  for (const s of settled) {
    for (const [id, n] of Object.entries(s.promoUsage)) {
      usage.set(id, (usage.get(id) ?? 0) + n)
    }
  }
  const promoUsage: Record<string, number> = {}
  for (const id of [...usage.keys()].sort()) promoUsage[id] = usage.get(id)!

  // §12.6: top route by net (tie-break smallest routeId); null when no routes.
  let topRouteByNet: string | null = null
  for (const s of settled) {
    if (
      topRouteByNet === null ||
      s.netTotal > netOf(settled, topRouteByNet) ||
      (s.netTotal === netOf(settled, topRouteByNet) && s.routeId < topRouteByNet)
    ) {
      topRouteByNet = s.routeId
    }
  }

  // §12.2/§12.5: territory accounts = union of the stops of every included
  // route (from getRoutes()), deduplicated.
  const routeById = new Map(getRoutes().map((r) => [r.id, r]))
  const territory = new Set<string>()
  for (const r of input.routes) {
    const def = routeById.get(r.routeId)
    if (!def) continue // unreachable: settleRoute already validated the routeId
    for (const stop of def.stops) territory.add(stop.accountId)
  }

  // §12.5: group territory accounts by region; roll up status/overdue/score.
  const regionOf = new Map(getAccounts().map((a) => [a.id, a.region]))
  const auditById = new Map(audits.map((a) => [a.accountId, a]))
  const byRegion = new Map<string, RegionHealth & { _scoreSum: number; _scoreCount: number }>()
  for (const accountId of territory) {
    const region = regionOf.get(accountId)!
    const audit = auditById.get(accountId)!
    let bucket = byRegion.get(region)
    if (!bucket) {
      bucket = {
        region,
        accounts: 0,
        healthy: 0,
        watch: 0,
        critical: 0,
        unvisited: 0,
        overdue: 0,
        avgWeightedScore: null,
        _scoreSum: 0,
        _scoreCount: 0,
      }
      byRegion.set(region, bucket)
    }
    bucket.accounts += 1
    bucket[audit.status] += 1
    if (audit.overdue) bucket.overdue += 1
    if (audit.weightedScore !== null) {
      bucket._scoreSum += audit.weightedScore
      bucket._scoreCount += 1
    }
  }
  const regions: RegionHealth[] = [...byRegion.values()]
    .sort((a, b) => (a.region < b.region ? -1 : a.region > b.region ? 1 : 0))
    .map(({ _scoreSum, _scoreCount, ...rest }) => ({
      ...rest,
      avgWeightedScore: _scoreCount > 0 ? round2(_scoreSum / _scoreCount) : null,
    }))

  // §12.6: territory accounts flagged overdue, sorted ascending.
  const overdueAccounts = [...territory]
    .filter((id) => auditById.get(id)!.overdue)
    .sort()

  return {
    asOf: input.asOf,
    date: input.date,
    routeCount: input.routes.length,
    netTotal,
    commissionTotal,
    perRoute,
    promoUsage,
    regions,
    topRouteByNet,
    overdueAccounts,
  }
}

// Net of a route id among the settled results (small N; readability over speed).
function netOf(settled: Array<{ routeId: string; netTotal: number }>, routeId: string): number {
  return settled.find((s) => s.routeId === routeId)!.netTotal
}
