// Shared plumbing for bughunter.mjs and gate.mjs: builds a disposable
// participant-repo-shaped workspace (src/data + src/pricing) under
// judge-kit/.work/ and runs the kit's own vitest against it with a JSON
// reporter. Dependency-free — node + the vitest already in node_modules.
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const KIT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const DATA_DIR = join(KIT_DIR, 'reference', 'src', 'data')
export const REFERENCE_ENGINE = join(KIT_DIR, 'reference', 'src', 'pricing', 'engine.ts')
export const MUTANTS_DIR = join(KIT_DIR, 'mutants')
export const JUDGE_DIR = join(KIT_DIR, 'reference', 'src', 'pricing', '__judge__')

// The three scored modules and where their hidden suites live.
export const MODULES = ['pricing', 'audit', 'settlement']
export const JUDGE_DIRS = Object.fromEntries(
  MODULES.map((m) => [m, join(KIT_DIR, 'reference', 'src', m, '__judge__')]),
)

const VITEST_BIN = join(KIT_DIR, 'node_modules', 'vitest', 'vitest.mjs')

// Workspaces live under judge-kit/.work so node resolution walks up and finds
// the kit's node_modules (vitest, typescript) without any install step.
export function makeWorkRoot(prefix) {
  const root = join(KIT_DIR, '.work', `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  mkdirSync(root, { recursive: true })
  return root
}

export function removeWorkRoot(root) {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  } catch {
    // Windows can hold file locks briefly after a killed run; a stale .work
    // folder is harmless — note it rather than fail the scoring run.
    console.error(`note: could not remove ${root}; delete it manually.`)
  }
}

// Builds <root>/<variant>/ mirroring the participant repo layout, with the
// given engine at src/pricing/engine.ts and each extra file copied to its
// destination relative to src/pricing/.
export function buildWorkspace(root, variant, engineFile, pricingFiles) {
  const ws = join(root, variant)
  const pricing = join(ws, 'src', 'pricing')
  mkdirSync(pricing, { recursive: true })
  cpSync(DATA_DIR, join(ws, 'src', 'data'), { recursive: true })
  cpSync(engineFile, join(pricing, 'engine.ts'))
  for (const [relDest, srcFile] of Object.entries(pricingFiles)) {
    const dest = join(pricing, relDest)
    mkdirSync(dirname(dest), { recursive: true })
    cpSync(srcFile, dest)
  }
  writeFileSync(join(ws, 'package.json'), JSON.stringify({ name: variant, private: true, type: 'module' }, null, 2))
  writeFileSync(
    join(ws, 'vitest.config.ts'),
    "import { defineConfig } from 'vitest/config'\n" +
      "export default defineConfig({ test: { environment: 'node', include: ['src/**/*.test.ts'] } })\n",
  )
  return ws
}

// Copy every non-test .ts/.tsx source under a module dir, preserving structure.
function copyModuleSources(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true })
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '__judge__') continue
    const from = join(srcDir, entry.name)
    if (entry.isDirectory()) {
      copyModuleSources(from, join(destDir, entry.name))
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      cpSync(from, join(destDir, entry.name))
    }
  }
}

// Builds <root>/<variant>/ from a PARTICIPANT REPO: canonical data + the repo's
// module sources (pricing/audit/settlement, tests stripped) + all hidden suites.
export function buildRepoWorkspace(root, variant, repoDir) {
  const ws = join(root, variant)
  mkdirSync(ws, { recursive: true })
  cpSync(DATA_DIR, join(ws, 'src', 'data'), { recursive: true })
  for (const m of MODULES) {
    const src = join(repoDir, 'src', m)
    if (existsSync(src)) copyModuleSources(src, join(ws, 'src', m))
    const judge = JUDGE_DIRS[m]
    if (existsSync(judge)) cpSync(judge, join(ws, 'src', m, '__judge__'), { recursive: true })
  }
  writeFileSync(join(ws, 'package.json'), JSON.stringify({ name: variant, private: true, type: 'module' }, null, 2))
  writeFileSync(
    join(ws, 'vitest.config.ts'),
    "import { defineConfig } from 'vitest/config'\n" +
      "export default defineConfig({ test: { environment: 'node', include: ['src/**/*.test.ts'] } })\n",
  )
  return ws
}

// Expected number of tests per hidden-suite kind, counted statically from the
// judge files themselves — so a module that fails to compile (its tests never
// collect) still shows the right denominator and can never pass vacuously.
export function expectedJudgeCounts() {
  const counts = { core: 0, bonus: 0 }
  for (const m of MODULES) {
    const dir = JUDGE_DIRS[m]
    if (!existsSync(dir)) continue
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.test.ts'))) {
      const body = readFileSync(join(dir, f), 'utf8')
      const n = (body.match(/^\s*(?:it|test)\s*\(/gm) || []).length
      if (f.includes('core')) counts.core += n
      else counts.bonus += n
    }
  }
  return counts
}

// Runs `vitest run` in the workspace. Never throws: a compile error, failing
// tests, or a hung run all come back as a result object.
//   { ok, timedOut, tests: [{ file, fullName, status }], error }
export function runVitest(ws, { timeoutMs = 120_000 } = {}) {
  const outFile = join(ws, 'vitest-result.json')
  return new Promise((resolvePromise) => {
    const child = execFile(
      process.execPath,
      [VITEST_BIN, 'run', '--reporter=json', '--outputFile', outFile, '--pool=threads'],
      {
        cwd: ws,
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, CI: '1', NO_COLOR: '1' },
      },
      (err, _stdout, stderr) => {
        const timedOut = Boolean(err && child.killed)
        if (!existsSync(outFile)) {
          resolvePromise({
            ok: false,
            timedOut,
            tests: [],
            error: timedOut ? `timed out after ${timeoutMs}ms` : `vitest produced no result file\n${tail(stderr)}`,
          })
          return
        }
        try {
          const report = JSON.parse(readFileSync(outFile, 'utf8'))
          const tests = []
          for (const fileResult of report.testResults ?? []) {
            for (const a of fileResult.assertionResults ?? []) {
              tests.push({ file: fileResult.name ?? '', fullName: a.fullName ?? a.title, status: a.status })
            }
          }
          resolvePromise({ ok: true, timedOut: false, tests, error: null })
        } catch (parseErr) {
          resolvePromise({ ok: false, timedOut, tests: [], error: `unreadable vitest JSON: ${parseErr.message}` })
        }
      },
    )
  })
}

function tail(text, lines = 8) {
  return String(text ?? '').trim().split(/\r?\n/).slice(-lines).join('\n')
}
