#!/usr/bin/env node
// Bug Hunter — mutation-testing scorer for participant ORACLE TEST files.
//
//   node bughunter.mjs <participant-test-file> [--name X] [--keep] [--timeout ms]
//
// The participant's test file must import the engine as './engine' (and may
// import '../data'), exactly like the participant repo's src/pricing layout.
// It is run against the reference engine and every mutant in mutants/:
//
//   COUNTING RULE  only tests that PASS on the reference engine count —
//                  a wrong-expected-value test cannot "kill" anything.
//   KILL RULE      a mutant is killed when >= 1 counting test fails on it.
//
// Output: kills/N, survivors, and the disqualified-test count. A test file
// that will not compile scores 0 kills; it never crashes the scorer.
// Exit codes: 0 scored, 1 usage/setup error.
import { existsSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import {
  MUTANTS_DIR,
  REFERENCE_ENGINE,
  buildWorkspace,
  makeWorkRoot,
  removeWorkRoot,
  runVitest,
} from './lib/vitest-runner.mjs'

// ---- args ------------------------------------------------------------------
const args = process.argv.slice(2)
const flags = { name: null, keep: false, timeout: 120_000 }
const positional = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--name') flags.name = args[++i]
  else if (args[i] === '--keep') flags.keep = true
  else if (args[i] === '--timeout') flags.timeout = Number(args[++i])
  else positional.push(args[i])
}
if (positional.length !== 1 || !Number.isFinite(flags.timeout) || flags.timeout <= 0) {
  console.error('usage: node bughunter.mjs <participant-test-file> [--name X] [--keep] [--timeout ms]')
  process.exit(1)
}
const testFile = resolve(positional[0])
if (!existsSync(testFile)) {
  console.error(`error: test file not found: ${testFile}`)
  process.exit(1)
}
const name = flags.name ?? basename(testFile)

// ---- engines under test ----------------------------------------------------
const mutants = existsSync(MUTANTS_DIR)
  ? readdirSync(MUTANTS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(MUTANTS_DIR, d.name, 'engine.ts')))
      .map((d) => ({ id: d.name, engine: join(MUTANTS_DIR, d.name, 'engine.ts') }))
      .sort((a, b) => a.id.localeCompare(b.id))
  : []
if (mutants.length === 0) {
  console.error(`error: no mutants found under ${MUTANTS_DIR}`)
  process.exit(1)
}

// Statuses keyed by fullName occurrence (duplicate titles pair by position).
function byOccurrence(tests) {
  const map = new Map()
  for (const t of tests) {
    if (!map.has(t.fullName)) map.set(t.fullName, [])
    map.get(t.fullName).push(t.status)
  }
  return map
}

const workRoot = makeWorkRoot('bughunter')
try {
  console.log(`Bug Hunter — ${name}`)
  console.log(`test file: ${testFile}`)
  console.log(`mutants:   ${mutants.length}\n`)

  // Reference run establishes which tests count.
  const refWs = buildWorkspace(workRoot, 'reference', REFERENCE_ENGINE, { 'own.test.ts': testFile })
  const ref = await runVitest(refWs, { timeoutMs: flags.timeout })

  const counting = [] // { fullName, occ }
  const disqualified = []
  if (ref.ok) {
    const seen = new Map()
    for (const t of ref.tests) {
      const occ = seen.get(t.fullName) ?? 0
      seen.set(t.fullName, occ + 1)
      if (t.status === 'passed') counting.push({ fullName: t.fullName, occ })
      else disqualified.push(t.fullName)
    }
  }
  console.log(`reference run: ${ref.tests.length} tests | ${counting.length} counting | ${disqualified.length} disqualified`)
  if (!ref.ok) console.log(`  reference run FAILED (${ref.error}) — no test counts, score is 0/${mutants.length}`)
  else if (ref.tests.length === 0)
    console.log('  file collected 0 tests (compile error or empty suite) — score is 0/' + mutants.length)
  for (const d of disqualified) console.log(`  disqualified (fails on reference): ${d}`)
  console.log('')

  // Mutant runs.
  const killed = []
  const survived = []
  for (const m of mutants) {
    let verdict
    if (counting.length === 0) {
      verdict = 'survived  (no counting tests)'
      survived.push(m.id)
    } else {
      const ws = buildWorkspace(workRoot, m.id, m.engine, { 'own.test.ts': testFile })
      const run = await runVitest(ws, { timeoutMs: flags.timeout })
      if (!run.ok) {
        // The suite passed on the reference but cannot complete on this mutant
        // — every counting test failed to produce a pass. That is a kill.
        verdict = `KILLED    (run failed on mutant: ${run.error})`
        killed.push(m.id)
      } else {
        const statuses = byOccurrence(run.tests)
        const failing = counting.filter(({ fullName, occ }) => statuses.get(fullName)?.[occ] !== 'passed')
        if (failing.length > 0) {
          verdict = `KILLED    (${failing.length}/${counting.length} counting tests fail; e.g. "${failing[0].fullName}")`
          killed.push(m.id)
        } else {
          verdict = 'survived'
          survived.push(m.id)
        }
      }
    }
    console.log(`  ${m.id.padEnd(22)} ${verdict}`)
  }

  console.log(`\nSCORE: ${killed.length}/${mutants.length} mutants killed (${counting.length} counting, ${disqualified.length} disqualified)`)
  if (survived.length > 0) console.log(`survivors: ${survived.join(', ')}`)
} finally {
  if (flags.keep) console.log(`\nworkspaces kept at ${workRoot}`)
  else removeWorkRoot(workRoot)
}
