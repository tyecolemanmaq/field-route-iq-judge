---
mode: agent
description: 'Audit a hidden core suite for tests that demand behavior the spec never stated.'
---

Audit the hidden core tests for fairness. Module: ${input:module:pricing | audit |
settlement | territory}.

The bar: **a core test is fair only if a careful reader of the spec could have derived the
behavior it asserts.** Core tests are the gate — anything that fails this bar is part of the
gate by accident.

1. Read `judge-kit/EXPECTED.md` first — it already maps each hidden test to the SPEC rule
   that licenses it. Your job is to check those claims, not to redo them from scratch.
2. Read `judge-kit/reference/src/${input:module}/__judge__/*.core.hidden.test.ts`.
3. For each assertion, verify the licensing clause actually says what the test assumes —
   `field-route-iq/SPEC.md` for pricing/audit/settlement,
   `judge-kit/part-d/SPEC-part-d.md` for territory.
4. Report a table: test name → the spec clause that licenses it, or **UNLICENSED** with what
   the test demands that the spec never says. Call out anything where `EXPECTED.md` claims a
   clause that doesn't hold up.

Do not edit any test to "fix" it. An unfair test is a finding for a human to rule on.
