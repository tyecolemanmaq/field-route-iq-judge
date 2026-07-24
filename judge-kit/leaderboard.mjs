#!/usr/bin/env node
/*
 * leaderboard.mjs — score every submission and write a self-contained, auto-refreshing
 * leaderboard.html for the projector. Open the HTML once; it reloads itself.
 *
 *   node leaderboard.mjs --forks --watch 120          # LIVE: rescore all forks every 120s
 *   node leaderboard.mjs --dir <folder>               # OFFLINE/TEST: score each subfolder
 *   node leaderboard.mjs --list forks.txt             # score owner/repo lines
 *
 * Options: --gate all|N (default all = 100% of core), --out <file>,
 *          --upstream owner/repo, --watch <seconds>, --open.
 * Scoring reuses gate.mjs (whole-repo mode: pricing + audit + settlement).
 * Never throws on a bad submission — it shows a status instead.
 */
import { execFileSync, execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = dirname(fileURLToPath(import.meta.url))
const GATE = join(KIT, 'gate.mjs')
const WORK = join(KIT, '.work', 'forks')

const MODULE_FILES = {
  pricing: 'src/pricing/engine.ts',
  audit: 'src/audit/shelfAudit.ts',
  settlement: 'src/settlement/settle.ts',
}

const a = process.argv.slice(2)
const args = {}
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) args[a[i].slice(2)] = i + 1 < a.length && !a[i + 1].startsWith('--') ? a[++i] : true
const gateArg = args.gate ?? 'all' // 'all' = 100% of core; a number = min core passes
const upstream = args.upstream || 'tyecolemanmaq/field-route-iq'
const outFile = resolve(args.out || 'leaderboard.html')
const watch = args.watch ? Math.max(20, Number(args.watch)) : 0
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/
const RED = /(child_process|node:fs\b|\bfs\.|readFileSync|writeFileSync|createWriteStream|fetch\s*\(|XMLHttpRequest|require\s*\(|eval\s*\(|process\.env)/
const sh = (cmd, cmdArgs) => execFileSync(cmd, cmdArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const cap = (s, re) => { const m = String(s).match(re); return m ? [Number(m[1]), Number(m[2])] : [0, 0] }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const readCost = (dir) => { const p = join(dir, 'COST.txt'); if (!existsSync(p)) return NaN; const m = readFileSync(p, 'utf8').match(/[\d,.]+/); return m ? Number(m[0].replace(/,/g, '')) : NaN }

// ---- resolve submissions to a list of {name, dir} -------------------------
function resolveSubmissions() {
  if (args.dir) {
    const base = resolve(args.dir)
    if (!existsSync(base)) { console.error(`--dir not found: ${base}`); process.exit(1) }
    return readdirSync(base).map((n) => ({ name: n, dir: join(base, n) }))
      .filter((s) => { try { return statSync(s.dir).isDirectory() } catch { return false } })
  }
  let repos = []
  if (args.list) repos = readFileSync(args.list, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
  else {
    try { repos = sh('gh', ['api', `repos/${upstream}/forks`, '--paginate', '--jq', '.[].full_name']).split('\n').map((s) => s.trim()).filter(Boolean) }
    catch (e) { console.error('gh api forks failed — is gh authenticated?\n' + (e.stderr || e.message)); return [] }
  }
  repos = [...new Set(repos)].filter((r) => SAFE.test(r))
  mkdirSync(WORK, { recursive: true })
  const subs = []
  for (const full of repos) {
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
      subs.push({ name, dir })
    } catch { subs.push({ name, dir, note: 'clone/fetch failed' }) }
  }
  return subs
}

// ---- score one submission ---------------------------------------------------
function scoreOne(sub) {
  if (sub.note) return { name: sub.name, core: 0, coreTotal: 0, bonus: 0, bonusTotal: 0, cost: readCost(sub.dir), note: sub.note }
  const missing = Object.entries(MODULE_FILES).filter(([, f]) => !existsSync(join(sub.dir, f))).map(([m]) => m)
  if (missing.length === 3) return { name: sub.name, core: 0, coreTotal: 0, bonus: 0, bonusTotal: 0, cost: readCost(sub.dir), note: 'no modules yet' }

  // hash + red-flag over all present module sources (whole-solution dup detection)
  let concat = ''
  for (const [, f] of Object.entries(MODULE_FILES)) {
    const p = join(sub.dir, f)
    if (existsSync(p)) concat += readFileSync(p, 'utf8')
  }
  const hash = createHash('sha256').update(concat.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12)
  let flag = RED.test(concat) ? 'REVIEW' : ''

  let core = 0, coreTotal = 0, bonus = 0, bonusTotal = 0, note = ''
  try {
    const out = sh('node', [GATE, sub.dir])
    ;[core, coreTotal] = cap(out, /core:\s*(\d+)\/(\d+)/)
    ;[bonus, bonusTotal] = cap(out, /bonus:\s*(\d+)\/(\d+)/)
  } catch (e) {
    const out = String(e.stdout || '')
    ;[core, coreTotal] = cap(out, /core:\s*(\d+)\/(\d+)/)
    ;[bonus, bonusTotal] = cap(out, /bonus:\s*(\d+)\/(\d+)/)
    if (!coreTotal) note = 'submission crashed'
  }
  if (missing.length) note = note || `missing: ${missing.join(',')}`
  return { name: sub.name, core, coreTotal, bonus, bonusTotal, cost: readCost(sub.dir), hash, flag, note }
}

// ---- score, rank, flag dups ----------------------------------------------
function scoreAll() {
  const rows = resolveSubmissions().map(scoreOne)
  const byHash = {}
  for (const r of rows) if (r.hash) (byHash[r.hash] ||= []).push(r.name)
  for (const r of rows) if (r.hash && byHash[r.hash].length > 1) r.flag = `${r.flag ? r.flag + ' ' : ''}DUP`
  rows.forEach((r) => {
    const bar = gateArg === 'all' ? r.coreTotal : Number(gateArg)
    const passedCore = r.coreTotal > 0 && r.core >= bar
    const validCost = Number.isFinite(r.cost) && r.cost > 0
    r.qualified = passedCore && validCost
    // Passed the gate but recorded no real cost (missing or 0.00) → not rankable.
    if (passedCore && !validCost && !r.note) r.note = 'no cost recorded'
  })
  rows.sort((x, y) =>
    Number(y.qualified) - Number(x.qualified) ||
    (isNaN(x.cost) ? Infinity : x.cost) - (isNaN(y.cost) ? Infinity : y.cost) ||
    (y.core + y.bonus) - (x.core + x.bonus))
  return rows
}

// ---- render HTML ----------------------------------------------------------
function renderHTML(rows, stampHHMMSS) {
  const q = rows.filter((r) => r.qualified).length
  const gateLabel = gateArg === 'all' ? '100% core' : `${gateArg} core`
  const body = rows.length ? rows.map((r, i) => {
    const cls = r.qualified ? (i === 0 ? 'row champ' : 'row q') : 'row nq'
    const rank = r.qualified ? i + 1 : '—'
    const cost = isNaN(r.cost) ? '<span class="dim">—</span>' : esc(r.cost.toFixed(2))
    const status = r.note ? `<span class="tag warn">${esc(r.note)}</span>`
      : r.qualified ? '<span class="tag ok">qualified</span>' : '<span class="tag off">below gate</span>'
    const flags = (r.flag || '').split(' ').filter(Boolean).map((f) => `<span class="tag flag">${esc(f)}</span>`).join(' ')
    return `<tr class="${cls}"><td class="rk">${rank}</td><td class="nm">${esc(r.name)}${i === 0 && r.qualified ? ' <span class="crown">◆</span>' : ''}</td><td class="c">${r.core}/${r.coreTotal}</td><td class="c">${r.bonus}/${r.bonusTotal}</td><td class="cost">${cost}</td><td class="st">${status} ${flags}</td></tr>`
  }).join('\n') : '<tr><td colspan="6" class="empty">No submissions yet — waiting for the first push…</td></tr>'

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="15">
<title>Field Route IQ — Live Leaderboard</title>
<style>
 :root{--bg:#0c1016;--panel:#141b25;--hair:#233043;--ink:#eef2f7;--dim:#8595a8;
   --amber:#e6a24a;--green:#4bbd85;--warn:#e08658;--champ:#20180c;--mono:ui-monospace,"Cascadia Code","SF Mono",Menlo,Consolas,monospace}
 *{box-sizing:border-box}
 body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--mono);
   font-variant-numeric:tabular-nums;padding:28px 22px;min-height:100vh}
 .wrap{max-width:1000px;margin:0 auto}
 header{display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;margin-bottom:20px}
 h1{font-size:clamp(22px,3vw,32px);margin:0;letter-spacing:-.01em}
 h1 .amber{color:var(--amber)}
 .meta{font-size:13px;color:var(--dim);text-align:right}
 .meta b{color:var(--ink)}
 .tablewrap{overflow-x:auto}
 table{width:100%;border-collapse:collapse;font-size:clamp(15px,1.8vw,20px)}
 th{font-size:12px;text-transform:uppercase;letter-spacing:.09em;color:var(--dim);text-align:left;
   padding:8px 14px;border-bottom:1px solid var(--hair);font-weight:600}
 td{padding:13px 14px;border-bottom:1px solid var(--hair)}
 .rk{width:56px;color:var(--dim);font-weight:700}
 .nm{font-weight:600}
 td.c,td.cost{text-align:right;width:110px;white-space:nowrap}
 td.cost{font-weight:700;color:var(--amber)}
 .row.q .rk{color:var(--green)}
 .row.champ{background:linear-gradient(90deg,var(--champ),transparent)}
 .row.champ .rk,.row.champ td.cost{color:var(--amber)}
 .row.champ .crown{color:var(--amber)}
 .row.nq{color:var(--dim)}
 .row.nq td.cost{color:var(--dim)}
 .tag{font-size:11px;padding:2px 8px;border-radius:100px;white-space:nowrap}
 .tag.ok{background:rgba(75,189,133,.14);color:var(--green)}
 .tag.off{background:rgba(133,149,168,.12);color:var(--dim)}
 .tag.warn{background:rgba(224,134,88,.16);color:var(--warn)}
 .tag.flag{background:rgba(230,162,74,.14);color:var(--amber);margin-left:4px}
 .dim{color:var(--dim)}
 .empty{text-align:center;color:var(--dim);padding:40px 0}
 .foot{margin-top:16px;font-size:12px;color:var(--dim);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
</style></head><body><div class="wrap">
 <header>
   <h1>Field Route IQ <span class="amber">· live leaderboard</span></h1>
   <div class="meta"><b>${q}</b> qualified / <b>${rows.length}</b> submitted · gate <b>${gateLabel}</b><br>updated ${esc(stampHHMMSS)} · auto-refresh 15s</div>
 </header>
 <div class="tablewrap">
 <table>
   <thead><tr><th>#</th><th>participant</th><th>core</th><th>bonus</th><th>credits</th><th>status</th></tr></thead>
   <tbody>
${body}
   </tbody>
 </table>
 </div>
 <div class="foot"><span>Champion = lowest credits among qualifiers (gate ${gateLabel}, all three modules).</span><span>◆ champion · DUP = copied solution · REVIEW = eyeball it</span></div>
</div></body></html>`
}

// ---- run ------------------------------------------------------------------
function cycle(stamp) {
  const rows = scoreAll()
  writeFileSync(outFile, renderHTML(rows, stamp))
  const q = rows.filter((r) => r.qualified).length
  console.log(`[${stamp}] scored ${rows.length} submission(s), ${q} qualified → ${outFile}`)
  return rows
}

const now = () => new Date().toTimeString().slice(0, 8)
cycle(now())
if (args.open) {
  const cmd = process.platform === 'win32' ? `start "" "${outFile}"`
    : process.platform === 'darwin' ? `open "${outFile}"` : `xdg-open "${outFile}"`
  try { execSync(cmd, { stdio: 'ignore' }); console.log(`opened ${outFile} in your browser`) } catch {}
}
if (watch) {
  console.log(`watching — rescoring every ${watch}s. Open ${outFile} on the projector (it reloads itself). Ctrl+C to stop.`)
  setInterval(() => cycle(now()), watch * 1000)
}
