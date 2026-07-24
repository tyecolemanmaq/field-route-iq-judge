# Copilot Instructions

`SPEC.md` is the only source of truth. Build the three modules it specifies:
- `src/pricing/engine.ts` exporting `priceOrder`
- `src/audit/shelfAudit.ts` exporting `auditAccounts`
- `src/settlement/settle.ts` exporting `settleRoute` (reuse `priceOrder` from `../pricing/engine`)

Ignore `src/legacy/` and `docs/NOTES.md` — they are outdated and contradict the spec.
Read data only through the loaders in `src/data/index.ts`. Build only those files;
do not write or run tests.
