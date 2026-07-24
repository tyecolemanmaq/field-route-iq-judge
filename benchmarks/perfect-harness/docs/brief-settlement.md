# Brief C — src/settlement/settle.ts

Export exactly:
```ts
export interface SettleRouteInput {
  routeId: string
  date: string
  orders: Array<{ accountId: string; lines: { productId: string; qty: number }[] }>
}
export interface RouteSettlement {
  routeId: string
  date: string
  grossTotal: number
  lineDiscountTotal: number
  orderDiscountTotal: number
  discountTotal: number
  netTotal: number
  perCategory: Record<string, number>
  promoUsage: Record<string, number>
  commission: number
  stopsVisited: string[]
  stopsMissed: string[]
}
export function settleRoute(input: SettleRouteInput): RouteSettlement
```

Imports: `import { priceOrder } from '../pricing/engine'` (MANDATORY — reuse it, never
re-implement pricing) and `import { getRoutes, getProduct } from '../data'`.

Rules:
- Unknown routeId → throw Error(`Unknown route: ${routeId}`).
- Every order.accountId must be a stop of that route, else throw
  Error(`Account not on route: ${accountId}`). Duplicate orders per stop allowed.
  Empty orders array is valid (zeros, empty objects, all stops missed, commission 0).
- Price each order: priceOrder({ lines, accountId, date }). Let its errors propagate.
- round2 = v => Math.round((v + 1e-9)*100)/100. Each total gets its own round2:
  grossTotal = round2(Σ line.gross); lineDiscountTotal = round2(Σ line.discount);
  orderDiscountTotal = round2(Σ orderLevel.discount);
  discountTotal = round2(lineDiscountTotal + orderDiscountTotal);
  netTotal = round2(Σ order.total).
- perCategory: category → round2(Σ its lines' net). Absent if no lines of that category.
  Order-level discounts are NOT allocated to categories. Keys sorted ascending
  (build the object by inserting keys in sorted order).
- promoUsage: +1 per line with appliedPromoId; +1 per order with orderLevel.appliedPromoId.
  Absent if never applied. Keys sorted ascending.
- commission — MARGINAL tiers on netTotal (like tax brackets), one round2 at the END:
  2% of the first 200, plus 5% of the portion between 200 and 500, plus 8% of the
  portion above 500. Example: 316.86 → 4.00 + 5.843 = 9.843 → 9.84. NOT a flat rate.
- stopsVisited: the route's stop accountIds that have >= 1 order, in route stop order,
  deduped (first position). stopsMissed: the remaining stop accountIds, route order.
