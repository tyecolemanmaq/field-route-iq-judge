# Hidden-suite inventory — test name → SPEC rule

Every expected value is hand-computed from the seed JSON (arithmetic in a comment
above each assertion); the reference engine was never used to generate expectations.
Money assertions use exact `toBe` — §6 requires all output values to be rounded to
2dp half-up, so an unrounded float (e.g. `48.669999999999995`) is a spec violation.

## Core suite — `engine.core.hidden.test.ts` (38 tests, qualification gate)

| # | Test | SPEC rule |
|---|------|-----------|
| 1 | applies a category-scoped percent promo to a matching line (15% off beverages) | §3.1 category scope; §6 round-down (3.294 → 3.29) |
| 2 | applies a productIds-scoped percent promo (hydration 10% on energy drinks in June) | §3.1 productIds scope |
| 3 | applies the same percent promo to multiple matching lines in one order | §5 rule 6 |
| 4 | gives one free unit per complete buy2get1 group (cola qty 3) | §3.2 |
| 5 | repeats per complete group: buy2get1 with qty 7 → ⌊7/3⌋ = 2 free units | §3.2 repeat groups |
| 6 | yields no applied promo when qty is below one group and nothing else matches (choc qty 4) | §3.2 + §5 rule 3 |
| 7 | falls back to a percent promo when bogo computes 0 discount (cola qty 2) | §5 rule 3 ("percent beats bogo at qty 2"); §6 half-up (2.697 → 2.70) |
| 8 | picks bogo over 15% when bogo saves more (cola qty 6: 17.98 vs 8.09) | §5 rule 1 best-for-customer |
| 9 | picks 15% over 10% when both percent promos match (energy on 2026-07-20) | §5 rule 1; hydration candidacy on its validTo day |
| 10 | breaks equal-discount ties by earlier validFrom (two 15% cola promos) | §5 rule 2, stage 1 |
| 11 | breaks order-level ties by lexicographic id (both $6 snack thresholds qualify) | §5 rules 2+4, stage 2 (equal amountOff, equal validFrom) |
| 12 | promo is active on its validFrom day (cola bogo on 2026-07-10) | §4 inclusive validFrom |
| 13 | promo is NOT active the day before validFrom (cola bogo on 2026-07-09) | §4 |
| 14 | promo is active on its validTo day (cola bogo on 2026-07-25) | §4 inclusive validTo |
| 15 | promo is NOT active the day after validTo (cola bogo on 2026-07-26) | §4 |
| 16 | hydration promo is active on its validFrom day 2026-06-01 | §4 inclusive validFrom |
| 17 | no promo applies the day before hydration validFrom (2026-05-31) | §4 |
| 18 | ignores an expired promo (June snack sale on 2026-07-20) | §4 |
| 19 | ignores a future promo and returns a fully-null promo shape (fall household) | §4; §2 output shape, appliedPromoId null |
| 20 | segment-restricted promo applies to an eligible (premium) account | §4 eligibleSegments |
| 21 | segment-restricted promo is ignored for an ineligible (independent) account | §4 eligibleSegments |
| 22 | segment-restricted promo is active on its validTo day (premium dairy, 2026-07-22) | §4 inclusive validTo × eligibleSegments |
| 23 | segment-restricted promo expires the day after validTo (premium dairy, 2026-07-23) | §4 |
| 24 | chain-only order threshold applies for a chain account | §4 eligibleSegments on threshold; §3.3 |
| 25 | chain-only order threshold is ignored for an independent account | §4 eligibleSegments on threshold |
| 26 | applies $6 off when snack nets exceed the $50 minimum | §3.3 happy path |
| 27 | qualifies at exactly minSubtotal (snack nets 50.00, inclusive ≥) | §3.3 inclusive minSubtotal |
| 28 | evaluates the threshold on post-line-discount nets, not gross | §3.3 "after all line-level promos" |
| 29 | stacks a line-level promo with an order-level promo | §5 rule 5 |
| 30 | rounds half-up: 25% of 6.70 = 1.675 → 1.68 | §6 half-up at exact .xx5 |
| 31 | rounds half-up: 15% of 14.50 = 2.175 → 2.18 | §6 half-up at exact .xx5 |
| 32 | rounds below half down: 15% of 21.96 = 3.294 → 3.29 | §6 |
| 33 | prices an empty cart to zero with no promotions applied | §7 empty lines |
| 34 | throws "Unknown product: \<id>" for a product not in the catalog | §7 exact message |
| 35 | throws "Unknown account: \<id>" for an account not in the book | §7 exact message |
| 36 | throws "Invalid qty for \<productId>" when qty is 0 | §7 exact message |
| 37 | throws "Invalid qty for \<productId>" when qty is negative | §7 |
| 38 | throws "Invalid qty for \<productId>" when qty is not an integer | §7 |

(Table numbering is inventory order; vitest reports them grouped by describe block.)

## Bonus suite — `engine.bonus.hidden.test.ts` (8 tests, tie-breaks only)

| # | Test | SPEC rules exercised |
|---|------|----------------------|
| B1 | chain threshold lost when line discounts drag beverage nets below the minimum | §3.3 post-discount nets × §4 segments (gross 43.92 ≥ 40, net 37.33 < 40) |
| B2 | bogo, two percent promos, and the chain threshold interact on one beverage cart | §5 rules 1+5 × §4 (hydration validTo day) × §3.2/§3.3 |
| B3 | when thresholds in two categories qualify, only the larger amountOff applies | §5 rule 4 largest-amountOff ($6 snacks beats $5 beverages) |
| B4 | prices a large mixed cart across every category for a premium account | everything at once: §3.1/§3.2/§3.3, §4, §5, §6 (8 lines, subtotal 139.26) |
| B5 | choc buy3get2 qty 9 → only one complete group → 2 free units | §3.2 (⌊9/5⌋ = 1, partial second group ignored) |
| B6 | choc buy3get2 qty 10 → two complete groups → 4 free units | §3.2 |
| B7 | adding a 5th chocolate bar triggers its bogo, loses the snack threshold, and RAISES the total | §3.2 × §3.3 (net drops below minSubtotal; total goes up) |
| B8 | bogo is evaluated per cart line: splitting cola 3 into 2+1 lines loses the free unit | §3.2/§5 are per-line; §5 rules 2+3 on each split line |

## Audit core suite — `audit.core.hidden.test.ts` (17 tests, qualification gate)

| # | Test | SPEC rule |
|---|------|-----------|
| 1 | returns one audit per account, sorted by accountId ascending, all fields computed (asOf 2026-07-20) | §10.1 one entry per account, sorted; full-field check of all 8 accounts |
| 2 | throws "Invalid date: \<asOf>" for a non-padded date (2026-7-1) | §10.1 exact message |
| 3 | throws "Invalid date: \<asOf>" for a slash-format date (07/20/2026) | §10.1 exact message |
| 4 | excludes visits dated after asOf: a-103 is unvisited on 2026-07-05 (its only visit is 07-06) | §10.2 cutoff; §10.3–§10.6 all-null/overdue/unvisited |
| 5 | shrinks the window: a-101 on 2026-07-05 counts only its two June visits | §10.2 cutoff × §10.3 divisor 5; §10.5 month-crossing days (6) |
| 6 | includes a visit dated exactly asOf (a-103 on 2026-07-06 → days 0) | §10.2 inclusive ≤; §10.5 same day → 0 |
| 7 | weights the 3 most recent visits 3-2-1, most recent heaviest (a-101, asOf 2026-07-20) | §10.3 (20/6 = 3.33; ascending order would give 16/6 = 2.67) |
| 8 | uses divisor 5 with exactly 2 counted visits (a-102, asOf 2026-07-20) | §10.3 divisor = Σ used weights (23/5 = 4.6, not 23/6) |
| 9 | uses divisor 3 with a single counted visit — score equals the shelfScore (a-103) | §10.3 (15/3 = 5; a fixed /6 gives 2.5 and misfiles the status) |
| 10 | is 'up' when the latest score beats the previous, null with fewer than 2 counted visits | §10.4 |
| 11 | is 'down' when the latest score is lower (a-106: 07-19:3 vs 07-10:4) | §10.4 (ascending order reports 'up') |
| 12 | is 'flat' when the latest two scores are equal (a-104: 07-19:2 vs 07-08:2) | §10.4 |
| 13 | counts whole calendar days from the latest counted visit to asOf (2026-07-20) | §10.5 date-only arithmetic |
| 14 | exactly 14 days is NOT overdue; 15 is (a-103: 07-06 visit, asOf 07-20 vs 07-21) | §10.5 strict > 14 |
| 15 | an account with no counted visits is overdue with all-null metrics (a-108 on 2026-07-14) | §10.5 null days → overdue; §10.6 unvisited |
| 16 | classifies every reachable score band at asOf 2026-07-20 | §10.6 (2 critical, 2.6/3.33/3.4 watch, 4.6 healthy) |
| 17 | a new lower visit drags a-106 from healthy to watch (3.4 < 3.5) | §10.6 boundary on the rounded score × §10.2 window |

## Audit bonus suite — `audit.bonus.hidden.test.ts` (4 tests, tie-breaks only)

| # | Test | SPEC rules exercised |
|---|------|----------------------|
| B1 | a-101 timeline: score, trend, status and overdue all evolve as asOf sweeps its history | §10.2–§10.6 at four asOf dates (incl. 17-day overdue with a non-null score) |
| B2 | one new visit flips a-105 from critical + overdue to watch + current (07-17 → 07-18) | §10.2 × §10.3–§10.6 (every field changes at once) |
| B3 | before the first visit in the log every account is unvisited (asOf 2026-06-19) | §10.1 shape × §10.5 null → overdue × §10.6 unvisited, all 8 accounts |
| B4 | a-103 boundary sweep: excluded → same-day → 14 days → 15 days | §10.2 inclusive ≤ × §10.5 boundary; overdue is independent of status |

## Public tests — `public/engine.public.test.ts` (6 tests, shipped to participants)

| # | Test | SPEC rule |
|---|------|-----------|
| P1 | applies a percent_off promo to a matching beverage line | §3.1 |
| P2 | applies a simple bogo: chocolate buy 3 get 2 at qty 5 → 2 free | §3.2 |
| P3 | ignores an expired promotion | §4 |
| P4 | prices an empty cart to zero | §7 |
| P5 | throws for an unknown product | §7 |
| P6 | returns the documented result shape with subtotal and total | §2 output shape |

## Coverage notes / spec interpretations

- **`total` clamped at 0 (§7) is untestable with this seed data.** Every threshold
  promo requires a category net ≥ 40 while the largest `amountOff` is $6, so a
  qualifying order's subtotal always exceeds the discount. Same for line `net`
  clamping (max percent is 30%, bogo free units < qty). The reference engine still
  implements both clamps; no hidden test can exercise them without new seed data.
- **`promo-hydration-10` on its validTo day (2026-07-20) can never win a line** —
  `promo-bev15` (15% > 10%) covers the same products for all of July. Its validTo
  inclusivity is therefore asserted via candidacy (core #9 comment) and its
  validFrom boundary directly (core #16/#17); validTo-day inclusivity is tested
  head-on with `promo-cola-bogo` (07-25) and `promo-premium-dairy` (07-22).
- **Error precedence** (unknown account vs unknown product vs invalid qty) is not
  defined by the SPEC; no hidden test mixes two error conditions in one call.
- Duplicate `productId` cart lines are not forbidden by §2; B8 treats each line
  independently, which follows directly from §3.2/§5 being defined over lines.
- **Audit §10.1 date validation is a shape check only** (`^\d{4}-\d{2}-\d{2}$`).
  Whether a format-valid but non-calendar date (e.g. `2026-13-40`) should throw
  is unspecified; no hidden test probes it either way, so participants who add
  or omit calendar validation are not penalized.
- **Audit §10.2 id-descending tie-break is untestable** — no account has two
  visits on the same date. Likewise the **§10.3 3-visit cap** — no account has
  more than 3 visits, so a 4th-most-recent visit never exists to be excluded.
  The reference implements both; no hidden test can exercise them without new
  seed data.
- **Audit §10.6 exact boundaries (2.5 / 3.5) are unreachable**: the rounded
  scores reachable from this visit log are 2, 2.6, 3, 3.33, 3.4, 4, 4.6, 5.
  Core #16/#17 pin the nearest reachable values (2.6 above the critical line,
  3.4 just under healthy).
- **Audit §10.4 trend compares raw shelfScores** of the latest two counted
  visits, not weighted values — the only reading consistent with "compare the
  latest score s₁ to the previous s₂".
