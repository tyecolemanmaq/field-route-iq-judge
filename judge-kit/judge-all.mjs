#!/usr/bin/env node
/*
 * judge-all.mjs — score every participant's submission branch and print a leaderboard.
 *
 * Setup: everyone works on a branch `submit/<name>` in ONE shared repo, writes their
 * total token cost into `COST.txt` at the repo root, and pushes.
 *
 * Usage:
 *   node judge-all.mjs --repo <path-to-shared-repo-clone> [--pattern submit/] [--gate 38]
 *
 * For each matching branch it: checks the branch out, runs gate.mjs against
 * src/pricing/engine.ts, reads COST.txt, and ranks: gate-passers first, then by
 * lowest cost, then by highest correctness. Re-run it at each checkpoint for a live board.
 */
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const KIT = dirname(fileURLToPath(import.meta.url))
const args = {}
{
  const a = process.argv.slice(2)
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue
    const key = a[i].slice(2)
    args[key] = i + 1 < a.length && !a[i + 1].startsWith('--') ? a[++i] : true
  }
}
const repo = args.repo
const pattern = args.pattern || 'submit/'
const gateBar = Number(args.gate ?? 38) // core tests required to qualify
if (!repo || !existsSync(repo)) { console.error('Pass --repo <path to shared repo clone>'); process.exit(1) }

const git = (c) => execSync(`git -C "${repo}" ${c}`, { encoding: 'utf8' }).trim()
git('fetch --all --quiet || true')

// collect remote + local submit/* branches, de-duplicated by participant name
const raw = git('branch -a --format=%(refname:short)').split('\n')
const branches = [...new Set(
  raw.map((b) => b.replace(/^origin\//, '')).filter((b) => b.startsWith(pattern)),
)]
if (!branches.length) { console.error(`No branches matching "${pattern}*" found.`); process.exit(1) }

const num = (s, re) => { const m = String(s).match(re); return m ? Number(m[1]) : 0 }
const rows = []
for (const br of branches) {
  const name = br.slice(pattern.length) || br
  try {
    git(`checkout --quiet --force ${br}`)
  } catch { rows.push({ name, core: 0, bonus: 0, cost: NaN, note: 'checkout failed' }); continue }

  const enginePath = join(repo, 'src/pricing/engine.ts')
  if (!existsSync(enginePath)) { rows.push({ name, core: 0, bonus: 0, cost: readCost(), note: 'no engine.ts' }); continue }

  let core = 0, bonus = 0, note = ''
  try {
    const out = execSync(`node "${join(KIT, 'gate.mjs')}" "${enginePath}"`, { encoding: 'utf8' })
    core = num(out, /core:\s*(\d+)\/\d+/)
    bonus = num(out, /bonus:\s*(\d+)\/\d+/)
  } catch (e) {
    const out = (e.stdout || '') + (e.stderr || '')
    core = num(out, /core:\s*(\d+)\/\d+/); bonus = num(out, /bonus:\s*(\d+)\/\d+/)
    if (!core && !bonus) note = 'engine crashed / no compile'
  }
  rows.push({ name, core, bonus, cost: readCost(), note })

  function readCost() {
    const p = join(repo, 'COST.txt')
    if (!existsSync(p)) return NaN
    const m = readFileSync(p, 'utf8').match(/[\d,.]+/)
    return m ? Number(m[0].replace(/,/g, '')) : NaN
  }
}

// rank: qualified (core >= gate) first, then lowest cost, then highest correctness
rows.forEach((r) => { r.qualified = r.core >= gateBar })
rows.sort((a, b) =>
  Number(b.qualified) - Number(a.qualified) ||
  (isNaN(a.cost) ? Infinity : a.cost) - (isNaN(b.cost) ? Infinity : b.cost) ||
  (b.core + b.bonus) - (a.core + a.bonus),
)

console.log(`\n=== LEADERBOARD  (gate = ${gateBar}/38 core; rank = lowest cost among qualifiers) ===\n`)
console.log('  #  name'.padEnd(24) + 'core   bonus  cost      status')
rows.forEach((r, i) => {
  const rank = r.qualified ? String(i + 1).padStart(3) : '  -'
  const cost = isNaN(r.cost) ? '   ?   ' : String(r.cost).padStart(7)
  const status = r.note ? r.note : r.qualified ? 'QUALIFIED' : 'not qualified'
  console.log(`${rank}  ${r.name.padEnd(18)} ${String(r.core).padStart(2)}/38  ${String(r.bonus).padStart(1)}/8   ${cost}   ${status}`)
})
console.log('')
