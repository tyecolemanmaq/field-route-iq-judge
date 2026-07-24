#!/usr/bin/env node
/*
 * dry-run.mjs — rehearse the leaderboard with a fake field (no GitHub needed).
 * Generates sample three-module submissions from the reference solution, scores
 * them, and opens the board — exactly what you'll see live:  node dry-run.mjs
 */
import { mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const KIT = dirname(fileURLToPath(import.meta.url))
const REF = join(KIT, 'reference', 'src')
const DIR = join(KIT, '.work', 'dryrun')
rmSync(DIR, { recursive: true, force: true })

const FILES = {
  pricing: ['pricing', 'engine.ts'],
  audit: ['audit', 'shelfAudit.ts'],
  settlement: ['settlement', 'settle.ts'],
}

function put(name, modules, cost, uniq = true) {
  for (const m of modules) {
    const [dirName, file] = FILES[m]
    const src = join(REF, dirName, file)
    if (!existsSync(src)) continue
    const dest = join(DIR, name, 'src', dirName, file)
    mkdirSync(dirname(dest), { recursive: true })
    let body = readFileSync(src, 'utf8')
    if (uniq) body += `\n// ${name}\n`
    writeFileSync(dest, body)
  }
  if (cost != null) writeFileSync(join(DIR, name, 'COST.txt'), String(cost))
}

// the field: complete solutions, partial ones, a copied pair, a crash, a no-cost
put('alice', ['pricing', 'audit', 'settlement'], 6.4)
put('chloe', ['pricing', 'audit', 'settlement'], 11.2)
put('farid', ['pricing', 'audit', 'settlement'], 12.0, false) // ┐ identical → DUP
put('greg', ['pricing', 'audit', 'settlement'], 12.5, false)  // ┘
put('ben', ['pricing', 'audit'], 5.1)                          // missing settlement → below gate
put('emma', ['pricing'], 3.2)                                  // only pricing → below gate
put('maya', ['pricing', 'audit', 'settlement'], null)          // forgot COST.txt
const dave = join(DIR, 'dave', 'src', 'pricing')               // broken engine
mkdirSync(dave, { recursive: true })
writeFileSync(join(dave, 'engine.ts'), 'export function priceOrder( { BROKEN')
writeFileSync(join(DIR, 'dave', 'COST.txt'), '2.0')

console.log('Generated 8 sample submissions. Scoring + opening the board...\n')
spawnSync('node', [join(KIT, 'leaderboard.mjs'), '--dir', DIR, '--out', join(KIT, 'leaderboard.html'), '--open'], { stdio: 'inherit' })
