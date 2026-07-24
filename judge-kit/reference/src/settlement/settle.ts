// Reference implementation of Route Settlement, written strictly from
// SPEC.md §11. This is the judging source of truth — never share.
import { getProduct, getRoutes } from '../data'
import { priceOrder, type CartLine, type PricedOrder } from '../pricing/engine'

export interface SettleRouteInput {
  routeId: string
  date: string // pricing date, passed through to priceOrder (§11.1)
  orders: Array<{ accountId: string; lines: CartLine[] }>
}

export interface RouteSettlement {
  routeId: string
  date: string
  grossTotal: number // §11.3
  lineDiscountTotal: number
  orderDiscountTotal: number
  discountTotal: number
  netTotal: number
  perCategory: Record<string, number> // §11.4
  promoUsage: Record<string, number> // §11.5
  commission: number // §11.6
  stopsVisited: string[] // §11.7
  stopsMissed: string[]
}

// Round to 2 decimal places, half-up (§6) — same helper as the pricing engine.
function round2(value: number): number {
  return Math.round((value + 1e-9) * 100) / 100
}

export function settleRoute(input: SettleRouteInput): RouteSettlement {
  // §11.2: route and stop validation before any pricing.
  const route = getRoutes().find((r) => r.id === input.routeId)
  if (!route) throw new Error(`Unknown route: ${input.routeId}`)

  const stopIds = route.stops.map((s) => s.accountId)
  for (const order of input.orders) {
    if (!stopIds.includes(order.accountId)) {
      throw new Error(`Account not on route: ${order.accountId}`)
    }
  }

  // §11.2: price each order via the pricing engine; its errors propagate unchanged.
  const priced: PricedOrder[] = input.orders.map((order) =>
    priceOrder({ lines: order.lines, accountId: order.accountId, date: input.date }),
  )
  const allLines = priced.flatMap((p) => p.lines)

  // §11.3: five money totals, each rounded independently.
  const grossTotal = round2(allLines.reduce((sum, l) => sum + l.gross, 0))
  const lineDiscountTotal = round2(allLines.reduce((sum, l) => sum + l.discount, 0))
  const orderDiscountTotal = round2(priced.reduce((sum, p) => sum + p.orderLevel.discount, 0))
  const discountTotal = round2(lineDiscountTotal + orderDiscountTotal)
  const netTotal = round2(priced.reduce((sum, p) => sum + p.total, 0))

  // §11.4: post-line-discount nets per category; order-level discounts are NOT
  // allocated; categories with no lines stay absent; keys sorted ascending.
  const categoryNets = new Map<string, number>()
  for (const line of allLines) {
    // priceOrder already validated every productId, so the lookup cannot miss.
    const category = getProduct(line.productId)!.category
    categoryNets.set(category, (categoryNets.get(category) ?? 0) + line.net)
  }
  const perCategory: Record<string, number> = {}
  for (const category of [...categoryNets.keys()].sort()) {
    perCategory[category] = round2(categoryNets.get(category)!)
  }

  // §11.5: +1 per priced line with an applied promo, +1 per applied order-level
  // promo; never-applied promos absent; keys sorted ascending.
  const usage = new Map<string, number>()
  const countUse = (promoId: string | null) => {
    if (promoId !== null) usage.set(promoId, (usage.get(promoId) ?? 0) + 1)
  }
  for (const line of allLines) countUse(line.appliedPromoId)
  for (const p of priced) countUse(p.orderLevel.appliedPromoId)
  const promoUsage: Record<string, number> = {}
  for (const id of [...usage.keys()].sort()) promoUsage[id] = usage.get(id)!

  // §11.6: marginal tiers on netTotal — 2% of the first 200, 5% of the portion
  // 200–500, 8% above 500 — a single round2 at the end.
  const commission = round2(
    Math.min(netTotal, 200) * 0.02 +
      Math.max(0, Math.min(netTotal, 500) - 200) * 0.05 +
      Math.max(0, netTotal - 500) * 0.08,
  )

  // §11.7: route stop order; a stop with ≥1 order is visited; a stop listed
  // twice on the route appears once, at its first position.
  const visited = new Set(input.orders.map((o) => o.accountId))
  const stopsVisited: string[] = []
  const stopsMissed: string[] = []
  const seen = new Set<string>()
  for (const id of stopIds) {
    if (seen.has(id)) continue
    seen.add(id)
    if (visited.has(id)) stopsVisited.push(id)
    else stopsMissed.push(id)
  }

  return {
    routeId: input.routeId,
    date: input.date,
    grossTotal,
    lineDiscountTotal,
    orderDiscountTotal,
    discountTotal,
    netTotal,
    perCategory,
    promoUsage,
    commission,
    stopsVisited,
    stopsMissed,
  }
}
