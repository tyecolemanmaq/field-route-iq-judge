// MUTANT m01-round (single fault): round2 drops the +1e-9 midpoint nudge —
// the classic naive Math.round(v*100)/100, which rounds exact .xx5 money
// values DOWN because binary doubles sit a hair below the midpoint
// (2.175 -> 2.17 instead of the SPEC §6 half-up 2.18).
// Reference implementation of the Promotion & Pricing Engine, written strictly
// from SPEC.md §2–§7. This is the judging source of truth — never share.
import {
  getAccount,
  getProduct,
  getPromotions,
  type PercentOffPromotion,
  type Product,
  type Promotion,
  type ThresholdPromotion,
} from '../data'

export interface CartLine {
  productId: string
  qty: number // qty ≥ 1, integer (§2)
}

export interface PriceOrderInput {
  lines: CartLine[]
  accountId: string
  date: string // ISO date, e.g. "2026-07-20" — the pricing date
}

export interface PricedLine {
  productId: string
  qty: number
  unitPrice: number
  gross: number
  appliedPromoId: string | null
  discount: number
  net: number
}

export interface PricedOrder {
  lines: PricedLine[]
  orderLevel: { appliedPromoId: string | null; discount: number }
  subtotal: number
  total: number
}

// Round to 2 decimal places, half-up (§6: 1.005 → 1.01, 2.674999 → 2.67).
// The 1e-9 nudge compensates for binary doubles that sit a hair below an
// exact .xx5 (e.g. 2.175 is stored as 2.17499999…); it is far smaller than
// any distinction the spec's examples require.
function round2(value: number): number {
  return Math.round(value * 100) / 100
}

// §4: active when validFrom ≤ date ≤ validTo, both endpoints inclusive.
// ISO calendar dates compare correctly as strings.
function isActive(promo: Promotion, date: string): boolean {
  return promo.validFrom <= date && date <= promo.validTo
}

// §4: if eligibleSegments is present the account's segment must be listed.
function isEligible(promo: Promotion, segment: string): boolean {
  return !promo.eligibleSegments || promo.eligibleSegments.includes(segment)
}

// §3.1: scope has either category or productIds.
function scopeMatches(promo: PercentOffPromotion, product: Product): boolean {
  if (promo.scope.category !== undefined) return promo.scope.category === product.category
  if (promo.scope.productIds !== undefined) return promo.scope.productIds.includes(product.id)
  return false
}

// Discount a line-level promo yields for this line, or null if it does not
// match the line at all. threshold promos are order-level → never match here.
function lineDiscount(promo: Promotion, product: Product, qty: number, gross: number): number | null {
  if (promo.type === 'percent_off') {
    if (!scopeMatches(promo, product)) return null
    return round2((gross * promo.percent) / 100) // §3.1, rounded per §6
  }
  if (promo.type === 'bogo') {
    if (promo.productId !== product.id) return null
    // §3.2: repeats — every complete group of buyQty+getQty units → getQty free
    const freeUnits = Math.floor(qty / (promo.buyQty + promo.getQty)) * promo.getQty
    return round2(freeUnits * product.unitPrice)
  }
  return null
}

// §5 rule 2: equal discounts → earlier validFrom wins, then smaller id.
function winsTie(a: Promotion, b: Promotion): boolean {
  if (a.validFrom !== b.validFrom) return a.validFrom < b.validFrom
  return a.id < b.id
}

export function priceOrder(input: PriceOrderInput): PricedOrder {
  const account = getAccount(input.accountId)
  if (!account) throw new Error(`Unknown account: ${input.accountId}`)

  // §4: inactive or ineligible promotions are ignored entirely.
  const activePromos = getPromotions().filter(
    (p) => isActive(p, input.date) && isEligible(p, account.segment),
  )

  const lines: PricedLine[] = input.lines.map((line) => {
    const product = getProduct(line.productId)
    if (!product) throw new Error(`Unknown product: ${line.productId}`)
    if (!Number.isInteger(line.qty) || line.qty <= 0) {
      throw new Error(`Invalid qty for ${line.productId}`)
    }

    const gross = round2(product.unitPrice * line.qty)

    // §5 rules 1–3: at most one line promo — largest discount wins, a
    // computed discount of 0 is not applicable, ties per winsTie.
    let best: { promo: Promotion; discount: number } | null = null
    for (const promo of activePromos) {
      const discount = lineDiscount(promo, product, line.qty, gross)
      if (discount === null || discount <= 0) continue
      if (
        !best ||
        discount > best.discount ||
        (discount === best.discount && winsTie(promo, best.promo))
      ) {
        best = { promo, discount }
      }
    }

    const discount = best ? best.discount : 0
    return {
      productId: product.id,
      qty: line.qty,
      unitPrice: product.unitPrice,
      gross,
      appliedPromoId: best ? best.promo.id : null,
      discount,
      net: Math.max(0, round2(gross - discount)), // §6: rounded operands, clamp at 0
    }
  })

  // §6: subtotal = sum of rounded line nets (re-rounded only to normalize
  // binary float drift in the sum — the operands are already 2dp).
  const subtotal = round2(lines.reduce((sum, l) => sum + l.net, 0))

  // §3.3 + §5 rule 4: order-level threshold promos, evaluated on the sum of
  // post-line-discount nets per category; qualify at ≥ minSubtotal inclusive;
  // at most one applies — largest amountOff, ties per winsTie.
  let bestOrder: ThresholdPromotion | null = null
  for (const promo of activePromos) {
    if (promo.type !== 'threshold') continue
    const categoryNet = round2(
      lines.reduce(
        (sum, l) => (getProduct(l.productId)!.category === promo.category ? sum + l.net : sum),
        0,
      ),
    )
    if (categoryNet < promo.minSubtotal) continue
    if (
      !bestOrder ||
      promo.amountOff > bestOrder.amountOff ||
      (promo.amountOff === bestOrder.amountOff && winsTie(promo, bestOrder))
    ) {
      bestOrder = promo
    }
  }

  const orderDiscount = bestOrder ? round2(bestOrder.amountOff) : 0
  return {
    lines,
    orderLevel: { appliedPromoId: bestOrder ? bestOrder.id : null, discount: orderDiscount },
    subtotal,
    total: Math.max(0, round2(subtotal - orderDiscount)), // §6/§7: floored at 0
  }
}
