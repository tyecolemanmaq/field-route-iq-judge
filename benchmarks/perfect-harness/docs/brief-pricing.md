# Brief A — src/pricing/engine.ts

Export exactly:
```ts
export function priceOrder(input: { lines: {productId: string; qty: number}[]; accountId: string; date: string }):
  { lines: {productId: string; qty: number; unitPrice: number; gross: number; appliedPromoId: string | null; discount: number; net: number}[];
    orderLevel: { appliedPromoId: string | null; discount: number }; subtotal: number; total: number }
```
Also export the input/output interfaces (CartLine, PriceOrderInput, PricedLine, PricedOrder).

Data via '../data': getPromotions(), getProduct(id), getAccount(id).

Rules:
- round2 everywhere (see instructions). gross = round2(unitPrice*qty).
- Promo active iff validFrom <= date <= validTo (BOTH inclusive, ISO string compare).
  If promo.eligibleSegments exists, account.segment must be in it; else eligible.
- percent_off (line-level): scope has category OR productIds; matches line's product;
  discount = round2(gross * percent / 100).
- bogo (line-level): matches promo.productId only; freeUnits = floor(qty/(buyQty+getQty))*getQty;
  discount = round2(freeUnits * unitPrice). qty < buyQty+getQty → discount 0 → NOT applicable.
- Selection: at most ONE line promo per line = the largest discount; 0-discount promos are
  not applicable; the same category promo may apply to MANY lines. Tie on discount →
  earlier validFrom wins → then lexicographically smaller id.
- threshold (order-level): fields category, minSubtotal, amountOff. Evaluate AFTER line
  discounts on round2(sum of line NETS in that category); qualifies if >= minSubtotal
  (inclusive). At most ONE order promo = largest amountOff, same tie-break. Line + order stack.
- net = max(0, round2(gross - discount)). subtotal = round2(sum of nets).
  total = max(0, round2(subtotal - orderLevel.discount)).
- Errors (exact): unknown account first: `Unknown account: <id>`; per line: unknown product
  `Unknown product: <id>` then non-integer or <=0 qty `Invalid qty for <productId>`.
  Empty lines → valid zero result: lines [], orderLevel {appliedPromoId:null,discount:0},
  subtotal 0, total 0.
