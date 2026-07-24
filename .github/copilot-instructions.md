# Copilot instructions — Field Route IQ

`field-route-iq/` is the challenge (brownfield app, three missing modules, `SPEC.md` is the
only source of truth — `src/legacy/` and `docs/NOTES.md` deliberately contradict it).
`benchmarks/` holds two reference harnesses. `judge-kit/` is the judge.

**Read `AGENTS.md` before running anything** — commands, what each number means, and the
reporting rules. `README.md` is the human version.

```bash
cd judge-kit && npm ci                 # setup, once
node judge-kit/gate.mjs <path-to-repo>  # score a submission → PASS/FAIL
node judge-kit/dry-run.mjs              # synthetic field, proves the kit runs
node judge-kit/judge-forks.mjs --gate 38  # score forks of a public upstream (needs gh)
```

Non-negotiables:

- **Never edit a hidden suite** (`judge-kit/reference/**/__judge__/`) to make a submission
  pass. If a test looks unfair, say so and cite the SPEC clause it lacks — that's a finding,
  not a fix. `judge-kit/EXPECTED.md` maps every test to the rule that licenses it.
- **Never judge inside a working tree.** `gate.mjs` builds its own workspace under
  `judge-kit/.work/`; point it at a clean clone.
- **Report the real output.** Failures, timeouts, and surprising scores get stated plainly
  with the command output.
- **If you're building a submission, not judging one:** `SPEC.md` is the only truth, and you
  write no tests — the agent never scores itself.

In VS Code chat, `/audit-fairness` (`.github/prompts/`) runs a suite audit, and the **Judge**
chat mode (`.github/chatmodes/judge.chatmode.md`) loads all of this for a session.
