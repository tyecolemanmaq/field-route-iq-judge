# Field Route IQ — agent guide

Read by GitHub Copilot CLI, by Copilot in VS Code (via `.github/copilot-instructions.md`),
and by any other agent that picks up `AGENTS.md`. `README.md` has the human version.

Three folders:

- `field-route-iq/` — the challenge. A brownfield app with three missing modules. `SPEC.md`
  is the **only** source of truth; `src/legacy/` and `docs/NOTES.md` deliberately contradict
  it.
- `benchmarks/` — two reference harnesses (`ok-harness`, `perfect-harness`) to compare
  against.
- `judge-kit/` — the judge: hidden suites, reference solution, gate, leaderboard.

## Setup

`cd judge-kit && npm ci` to score. `cd field-route-iq && npm install` to build.

## Jobs

**Score a submission.**

```bash
node judge-kit/gate.mjs <path-to-repo>          # --keep to inspect the built workspace
```

Exit 0 = PASS (100% of 68 core), 2 = FAIL, 1 = usage error. Report core and bonus per
module, not just the verdict: `0/17` on a module means it never compiled, which is a
different story from losing edge cases.

**Score a field of submissions.** `node judge-kit/leaderboard.mjs --dir <folder>` for local
folders; `node judge-kit/judge-forks.mjs --gate 38` for forks of a public upstream (needs
network and `gh auth status` green). Always surface the `REVIEW` (submission touches
fs/net/eval) and `DUP` (identical to another entry) flags — integrity signals, not noise.

**Check the kit runs at all.** `node judge-kit/dry-run.mjs` builds eight synthetic
submissions and scores them.

**Audit a hidden suite for fairness.** The bar: does a core test require behavior a careful
reader of `field-route-iq/SPEC.md` could not have derived? `judge-kit/EXPECTED.md` maps each
test to the SPEC rule that licenses it — start there, then read the assertion in
`judge-kit/reference/src/<module>/__judge__/*.core.hidden.test.ts`. Say plainly when you
can't find a licensing clause; that's a bug in the benchmark, not the submission.

## Ground rules

- **Never edit a hidden suite to make a submission pass.** An unfair test is a finding to
  report, not a thing to fix.
- **Never judge inside someone's working tree.** `gate.mjs` builds its own disposable
  workspace under `judge-kit/.work/` — point it at a clean clone and let it.
- **Report what the commands printed.** Failing runs, timeouts, and surprising scores get
  stated plainly, with the output.
- **Don't extrapolate.** Scoring is slow (a vitest boot per submission, ~10–20s each). Run
  the whole batch and wait; never spot-check a few and infer the rest.
- **If you are building a submission rather than judging one:** `SPEC.md` is the only truth,
  write no tests (the agent never scores itself), and remember that cost counts — the
  cheapest correct submission wins, so read less, not more.
