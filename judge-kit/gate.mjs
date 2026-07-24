#!/usr/bin/env node
// Gate — qualification scorer for a participant SUBMISSION (repo root).
//
//   node gate.mjs <participant-repo-root> [--name X] [--keep] [--timeout ms]
//   node gate.mjs <single-engine-file.ts> ...        (legacy pricing-only mode)
//
// Repo mode: builds a workspace from the repo's src/{pricing,audit,settlement}
// (tests stripped) + canonical src/data, injects ALL hidden suites, runs vitest.
// Denominators come from statically counting the judge files, so a module that
// fails to compile (its tests never collect) can never pass vacuously.
// Gate = 100% of core tests across all modules.
// Exit codes: 0 gate PASS, 2 gate FAIL, 1 usage/setup error.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import {
  JUDGE_DIR,
  MODULES,
  buildRepoWorkspace,
  buildWorkspace,
  expectedJudgeCounts,
  makeWorkRoot,
  removeWorkRoot,
  runVitest,
} from './lib/vitest-runner.mjs'

// ---- args ------------------------------------------------------------------
const args = process.argv.slice(2)
const flags = { name: null, keep: false, timeout: 180_000 }
const positional = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--name') flags.name = args[++i]
  else if (args[i] === '--keep') flags.keep = true
  else if (args[i] === '--timeout') flags.timeout = Number(args[++i])
  else positional.push(args[i])
}
if (positional.length !== 1 || !Number.isFinite(flags.timeout) || flags.timeout <= 0) {
  console.error('usage: node gate.mjs <participant-repo-root | engine.ts> [--name X] [--keep] [--timeout ms]')
  process.exit(1)
}
const target = resolve(positional[0])
if (!existsSync(target)) {
  console.error(`error: not found: ${target}`)
  process.exit(1)
}
const repoMode = statSync(target).isDirectory()
const name = flags.name ?? basename(target)

const workRoot = makeWorkRoot('gate')
try {
  console.log(`Gate — ${name}`)
  console.log(`target: ${target}\n`)

  let ws
  if (repoMode) {
    ws = buildRepoWorkspace(workRoot, 'gate', target)
  } else {
    // Legacy single-file mode: pricing judge suites only, sibling files included.
    const judgeFiles = readdirSync(JUDGE_DIR).filter((f) => f.endsWith('.test.ts'))
    const pricingFiles = Object.fromEntries(judgeFiles.map((f) => [join('__judge__', f), join(JUDGE_DIR, f)]))
    const engineDir = dirname(target)
    for (const f of readdirSync(engineDir)) {
      if (f === 'engine.ts' || /\.(test|spec)\.(ts|tsx)$/.test(f) || !/\.(ts|tsx)$/.test(f)) continue
      const full = join(engineDir, f)
      try { if (statSync(full).isDirectory()) continue } catch { continue }
      pricingFiles[f] = full
    }
    ws = buildWorkspace(workRoot, 'gate', target, pricingFiles)
  }

  const run = await runVitest(ws, { timeoutMs: flags.timeout })
  const expected = repoMode ? expectedJudgeCounts() : null
  if (!run.ok) {
    console.log(`run FAILED: ${run.error}`)
    if (expected) console.log(`core:  0/${expected.core}\nbonus: 0/${expected.bonus}`)
    console.log('\nVERDICT: FAIL (submission does not run against the hidden suite)')
    process.exit(2)
  }

  const isCore = (t) => basename(t.file).includes('core')
  const moduleOf = (t) => MODULES.find((m) => t.file.replace(/\\/g, '/').includes(`/src/${m}/`)) ?? 'other'
  const core = run.tests.filter(isCore)
  const bonus = run.tests.filter((t) => !isCore(t))
  const corePass = core.filter((t) => t.status === 'passed').length
  const bonusPass = bonus.filter((t) => t.status === 'passed').length
  const coreTotal = expected ? expected.core : core.length
  const bonusTotal = expected ? expected.bonus : bonus.length

  console.log(`core:  ${corePass}/${coreTotal}`)
  console.log(`bonus: ${bonusPass}/${bonusTotal}`)

  if (repoMode) {
    for (const m of MODULES) {
      const mc = core.filter((t) => moduleOf(t) === m)
      const collected = mc.length
      const passed = mc.filter((t) => t.status === 'passed').length
      const note = collected === 0 ? '  << module missing or does not compile' : ''
      console.log(`  ${m.padEnd(11)} core ${passed}/${collected}${note}`)
    }
  }
  for (const t of core.filter((x) => x.status !== 'passed')) console.log(`  core FAIL: ${t.fullName}`)

  // Gate = every expected core test collected AND passed.
  const pass = coreTotal > 0 && corePass === coreTotal
  console.log(`\nVERDICT: ${pass ? 'PASS' : 'FAIL'} (gate = 100% of ${coreTotal} core tests)`)
  process.exitCode = pass ? 0 : 2
} finally {
  if (flags.keep) console.log(`\nworkspace kept at ${workRoot}`)
  else removeWorkRoot(workRoot)
}
