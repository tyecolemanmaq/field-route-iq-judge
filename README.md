# Field Route IQ — a harness benchmark, and the judge that scores it

A brownfield TypeScript app with three modules deliberately missing, a spec that is the only
source of truth, and a hidden test suite that decides whether an agent got it right.

The point isn't that an agent can write the code — any capable model can. The point is that
the agent starts every run with **zero context**, so the files you put around it (repo map,
distilled briefs, reading list, progress notes) are its only memory. Engineering that
context is the skill being measured. **Cheapest correct submission wins.**

Everything here is runnable: the challenge, the reference harnesses, and the judge.

```
field-route-iq/     the challenge — brownfield app, SPEC.md, three missing modules
benchmarks/         two reference harnesses to measure yours against
judge-kit/          the judge — hidden suites, reference solution, gate, leaderboard
```

---

## Run the challenge

```bash
cd field-route-iq
npm install
```

Read `SPEC.md` and `RULES.md`. Point your agent at the repo, have it implement
`src/pricing/engine.ts`, `src/audit/shelfAudit.ts`, and `src/settlement/settle.ts`. Write the
harness files yourself — that's the exercise. `agent-run.mjs` runs a fixed prompt so runs stay
comparable. **Some files in that repo lie to you** (`src/legacy/`, `docs/NOTES.md`); the spec
is the only truth, and noticing that is part of the test.

## Score it

```bash
cd judge-kit
npm ci
node gate.mjs ../field-route-iq          # or any submission repo
```

```
core:  68/68
bonus: 16/16
  pricing     core 38/38
  audit       core 17/17
  settlement  core 13/13

VERDICT: PASS (gate = 100% of 68 core tests)
```

Exit code `0` = passed, `2` = failed, `1` = usage error. `--keep` leaves the built workspace
behind to inspect.

Other entry points:

| Command | What it does |
|---|---|
| `node dry-run.mjs` | eight synthetic submissions (complete, partial, copied, broken, missing-cost) → opens the leaderboard. Fastest proof the kit works on your machine |
| `node leaderboard.mjs --dir <folder>` | score every subfolder, write a self-refreshing HTML board |
| `node judge-forks.mjs --gate 38` | score every fork of a public upstream *(needs `gh auth login`)* |
| `node judge-all.mjs --repo <clone>` | score every `submit/*` branch in one shared repo |

## Compare your harness

`benchmarks/` holds two reference harnesses for the same challenge:

- `ok-harness/` — a reasonable instructions file. Better than nothing, doesn't pass.
- `perfect-harness/` — repo map + read-this-ignore-that + per-module distilled briefs +
  a progress file for staged runs.

Run the same model against both and the difference is the harness, not the model. The lesson
that keeps reproducing: **cheap comes from less context, not more.** An overloaded harness
scores worse than a lean one.

---

## How scoring works

**The gate is 100% of core.** Nothing else qualifies. Bonus tests are a tiebreaker signal
only. Among qualifiers, ranking is lowest cost — the agent credits/tokens you spent, which is
why iteration is strategic rather than free.

| Suite | Core | Bonus |
|---|---|---|
| pricing | 38 | 8 |
| audit | 17 | 4 |
| settlement | 13 | 4 |
| **gate total** | **68** | **16** |

Three properties worth knowing before you trust a score:

- **Denominators are counted statically** from the judge files (`expectedJudgeCounts()` in
  `judge-kit/lib/vitest-runner.mjs`), not from what vitest collected. A module that fails to
  compile reports `0/17`, never `0/0` — it can't pass vacuously by not running.
- **Submissions never run their own tests.** `gate.mjs` builds a throwaway workspace from the
  submission's `src/{pricing,audit,settlement}` with all `*.test.ts` stripped, drops in
  canonical `src/data` and the hidden suites, and runs vitest there. A submission's own tests
  can't influence its score, and its data files can't be edited to fit its answer.
- **Failure is never a crash.** A submission that won't compile, hangs, or throws comes back
  as a scored row with a status (`engine crashed`, `no engine.ts`, timeout), so one bad entry
  can't take down a board.

Two automatic integrity flags: `REVIEW` (submission touches fs/network/eval/dynamic-import)
and `DUP` (whitespace-normalized hash matches another entry — likely copied).

## Auditing the judge

`judge-kit/EXPECTED.md` maps **every hidden test to the SPEC rule that licenses it**. Every
expected value was hand-computed from the seed JSON, with the arithmetic in a comment above
each assertion — the reference engine was never used to generate expectations.

If you think a core test demands behavior a careful reader of `SPEC.md` could not have
derived, that's a bug in the benchmark, not in the submission. Open an issue and cite the
test plus the clause you'd expect to license it.

Start with `judge-kit/lib/vitest-runner.mjs` (workspace construction, denominator counting —
the two places a scoring bug would hide), then the suites in
`judge-kit/reference/src/*/__judge__/`, then `judge-kit/reference/src/pricing/engine.ts` for
the reference solution.

`judge-kit/mutants/` + `bughunter.mjs` are an alternate mutation-scoring mode: seven seeded
wrong engines the suite should catch, useful for checking the suite has teeth.

## Part D (optional fourth module)

`judge-kit/part-d/SPEC-part-d.md` specifies Territory Rollup, which must reuse the
settlement and audit modules. Its hidden suite (11 core, 2 bonus) ships in
`judge-kit/reference/src/territory/__judge__/`. It is deliberately **not** part of the 68-core
gate — it exists to test whether a harness generalizes to a feature it was never tuned for,
which is a different question from whether it can pass the original three.

---

Node 18+. `gh` CLI only for the fork commands. MIT-spirited: take it, fork it, run it in your
own team's session.
