# Copilot Instructions — Field Operations Suite

You wake with no context. This file and the files it names are your memory. Follow it exactly.

## Current run scope
Read `docs/PROGRESS.md` FIRST. Build ONLY the modules it marks as NEXT. Do not touch
modules marked DONE. Do not re-verify finished work.

## Repo map (do not explore beyond this)
- `SPEC.md` — full spec. Do NOT read it; use the distilled briefs below instead.
- `docs/brief-pricing.md` — everything needed for `src/pricing/engine.ts`.
- `docs/brief-audit.md` — everything needed for `src/audit/shelfAudit.ts`.
- `docs/brief-settlement.md` — everything needed for `src/settlement/settle.ts`.
- `src/data/index.ts` — typed loaders: getProducts/getAccounts/getPromotions/getRoutes/
  getVisits/getProduct/getAccount. Use ONLY these for data. Never read the JSON files.
- IGNORE COMPLETELY: `src/legacy/**`, `docs/NOTES.md` (deliberately wrong), all `src/pages/**`
  UI code, README, RULES, guide.html.

## Hard rules
- Create files only under `src/pricing/`, `src/audit/`, `src/settlement/`.
- Do not write or run tests. Do not run npm scripts. Write the code and stop.
- Money everywhere: round half-up to 2dp with `const round2 = v => Math.round((v + 1e-9) * 100) / 100`
  (naive rounding fails 2.175 → must be 2.18).
