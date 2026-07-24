#!/usr/bin/env node
// judge-forks.mjs — score every FORK of the upstream repo → live leaderboard.
//
// Public-repo + fork submission model (no participant list needed):
// participants FORK the upstream, commit src/pricing/engine.ts + COST.txt to
// their fork's default branch, and push. Forks are auto-discovered via the API.
//
// Usage:
//   node judge-forks.mjs [--upstream owner/repo] [--gate 38] [--list forks.txt]
//     --list : read newline-separated owner/repo instead of the API (for testing).
//
// Re-run at each checkpoint: it fetches each fork's latest default branch, so the
// board actually updates. Uses execFile (no shell) → no command injection.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = dirname(fileURLToPath(import.meta.url))
const WORK = join(KIT, '.work', 'forks')
const GATE = join(KIT, 'gate.mjs')

const a = process.argv.slice(2)
const args = {}
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) args[a[i].slice(2)] = i + 1 < a.length && !a[i + 1].startsWith('--') ? a[++i] : true
const upstream = args.upstream || 'tyecolemanmaq/field-route-iq'
const gateBar = Number(args.gate ?? 38)
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/
const sh = (cmd, cmdArgs) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const num = (s, re) => { const m = String(s).match(re); return m ? Number(m[1]) : 0 }
const readCost = (dir) => { const p = join(dir, 'COST.txt'); if (!existsSync(p)) return NaN; const m = readFileSync(p, 'utf8').match(/[\d,.]+/); return m ? Number(m[0].replace(/,/g, '')) : NaN }

// ---- discover forks -------------------------------------------------------
let forks = []
if (args.list) {
  forks = readFileSync(args.list, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
} else {
  try {
    forks = sh('gh', ['api', `repos/${upstream}/forks`, '--paginate', '--jq', '.[].full_name']).split('\n').map((s) => s.trim()).filter(Boolean)
  } catch (e) { console.error('gh api forks failed — is gh authenticated?\n' + (e.stderr || e.message)); process.exit(1) }
}
forks = [...new Set(forks)].filter((f) => SAFE.test(f)) // reject any name unsafe for shell/path
if (!forks.length) { console.log(`No forks of ${upstream} found yet.`); process.exit(0) }

mkdirSync(WORK, { recursive: true })
// heuristic red-flag: an engine has no business touching fs/network/eval/dynamic-import
const RED = /(child_process|node:fs\b|\bfs\.|readFileSync|writeFileSync|createWriteStream|fetch\s*\(|XMLHttpRequest|require\s*\(|eval\s*\(|process\.env|\bimport\s*\()/

const rows = []
for (const full of forks) {
  const name = full.split('/')[0]
  const dir = join(WORK, name)
  try {
    if (existsSync(join(dir, '.git'))) {
      sh('git', ['-C', dir, 'fetch', '--quiet', 'origin'])
      try { sh('git', ['-C', dir, 'remote', 'set-head', 'origin', '--auto']) } catch {}
      sh('git', ['-C', dir, 'reset', '--hard', '--quiet', 'origin/HEAD'])
    } else {
      sh('git', ['clone', '--quiet', '--depth', '1', `https://github.com/${full}.git`, dir])
    }
  } catch { rows.push({ name, core: 0, bonus: 0, cost: readCost(dir), note: 'clone/fetch failed' }); continue }

  const engine = join(dir, 'src', 'pricing', 'engine.ts')
  if (!existsSync(engine)) { rows.push({ name, core: 0, bonus: 0, cost: readCost(dir), note: 'no engine.ts' }); continue }
  const src = readFileSync(engine, 'utf8')
  const hash = createHash('sha256').update(src.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12)
  const flag = RED.test(src) ? 'REVIEW' : ''

  let core = 0, bonus = 0, note = ''
  try {
    const out = sh('node', [GATE, engine])
    core = num(out, /core:\s*(\d+)/); bonus = num(out, /bonus:\s*(\d+)/)
  } catch (e) {
    const out = String(e.stdout || '')
    core = num(out, /core:\s*(\d+)/); bonus = num(out, /bonus:\s*(\d+)/)
    if (!core && !bonus) note = 'engine crashed'
  }
  rows.push({ name, core, bonus, cost: readCost(dir), hash, flag, note })
}

// duplicate-engine detection (copying between public forks)
const byHash = {}
for (const r of rows) if (r.hash) (byHash[r.hash] ||= []).push(r.name)
for (const r of rows) if (r.hash && byHash[r.hash].length > 1) r.flag = `${r.flag ? r.flag + ' ' : ''}DUP`

rows.forEach((r) => { r.qualified = r.core >= gateBar })
rows.sort((x, y) =>
  Number(y.qualified) - Number(x.qualified) ||
  (isNaN(x.cost) ? Infinity : x.cost) - (isNaN(y.cost) ? Infinity : y.cost) ||
  (y.core + y.bonus) - (x.core + x.bonus))

console.log(`\n=== LEADERBOARD — forks of ${upstream}  (gate ${gateBar}/38 core; rank = lowest cost among qualifiers) ===\n`)
console.log('  #  participant'.padEnd(26) + 'core   bonus  cost     flags   status')
rows.forEach((r, i) => {
  const rank = r.qualified ? String(i + 1).padStart(3) : '  -'
  const cost = isNaN(r.cost) ? '  ?  ' : String(r.cost).padStart(6)
  const status = r.note || (r.qualified ? 'QUALIFIED' : 'not qualified')
  console.log(`${rank}  ${r.name.padEnd(20)} ${String(r.core).padStart(2)}/38  ${r.bonus}/8   ${cost}   ${(r.flag || '').padEnd(6)}  ${status}`)
})
console.log(`\n(${rows.length} submissions. Flags: REVIEW = engine touches fs/net/eval — eyeball it; DUP = identical engine to another entry — likely copied.)\n`)
