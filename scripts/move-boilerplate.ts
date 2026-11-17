/**
 * Move the shared parish-level history out of individual church narratives
 * and onto the parish pages.
 *
 *   npx tsx scripts/move-boilerplate.ts --dry-run   # report what would change
 *   npx tsx scripts/move-boilerplate.ts             # apply
 *
 * A paragraph in a narrative's "## History" section that appears word for word
 * in SHARED_MIN+ narratives says nothing about that church. The script:
 *
 *   1. writes content/parishes/<slug>.md for each parish from the shared
 *      paragraphs its churches carry, in their usual order — but only when the
 *      file does not exist yet, so a hand-edited parish page is never replaced;
 *   2. removes those paragraphs from each narrative, putting one pointer
 *      sentence (to the parish page and the island history) where the first
 *      one stood.
 *
 * Nothing is deleted from the site: every removed paragraph is on the parish
 * page of each parish whose churches carried it. Links are relative, so they
 * work under any deploy base. Re-running is safe: once moved, the paragraphs
 * are no longer shared, so there is nothing further to do.
 */
import fs from 'node:fs'
import path from 'node:path'
import { PARISHES } from '../src/lib/parishes'
import { POINTER_PREFIX, findShared, normalise, readNarratives, readRows, removeParagraphs, type SharedParagraph } from './boilerplate-text'

const DRY = process.argv.includes('--dry-run')
const PARISH_DIR = path.resolve('content/parishes')
const slugOf = new Map(PARISHES.map(p => [p.name, p.slug]))

const rows = readRows()
const narratives = readNarratives(rows)
const shared = findShared(narratives, 'History')
const sharedByKey = new Map(shared.map(s => [s.key, s]))

if (shared.length === 0) {
  console.log('Nothing to move: no History paragraph is shared by 5+ narratives.')
  process.exit(0)
}

// ── 1. Parish pages ───────────────────────────────────────────────────
// A parish receives every shared paragraph one of its churches carries. Where
// two variants of the same passage reach one parish (a template was revised
// part-way through), keep the one more of its churches carry.
fs.mkdirSync(PARISH_DIR, { recursive: true })
const written: string[] = []
const skipped: string[] = []
for (const parish of PARISHES) {
  const ids = new Set(rows.filter(r => r.parish === parish.name).map(r => r.id))
  const carried = shared
    .map(s => ({ s, n: s.files.filter(f => ids.has(f)).length }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n)
  const chosen: { s: SharedParagraph; n: number }[] = []
  for (const x of carried) {
    const opening = normalise(x.s.text).slice(0, 60)
    if (chosen.some(c => normalise(c.s.text).slice(0, 60) === opening)) continue
    chosen.push(x)
  }
  chosen.sort((a, b) => a.s.position - b.s.position)
  if (chosen.length === 0) continue

  const file = path.join(PARISH_DIR, `${parish.slug}.md`)
  if (fs.existsSync(file)) { skipped.push(parish.slug); continue }
  const md = [
    `<!-- Assembled by scripts/move-boilerplate.ts from passages the parish's church narratives shared word for word. Edit freely: the script never overwrites an existing file. -->`,
    ...chosen.map(c => c.s.text),
    `*The island-wide history of the Church in Jamaica — slavery, Emancipation, disestablishment and after — is told in full in [the history](../../history/).*`,
  ].join('\n\n') + '\n'
  if (!DRY) fs.writeFileSync(file, md)
  written.push(`${parish.slug} (${chosen.length} paragraphs)`)
}

// ── 2. Narratives ─────────────────────────────────────────────────────
let changedFiles = 0, removedParas = 0
const pointer = (parish: string) => {
  const slug = slugOf.get(parish)
  const parishLink = slug ? `[${parish} parish page](../../parish/${slug}/)` : `${parish} parish page`
  return `${POINTER_PREFIX} — its founding, slavery and the planter church, Emancipation and disestablishment — is told on the ${parishLink}; the island-wide history of the Church in Jamaica is [told in full here](../../history/).*`
}
for (const n of narratives) {
  const file = path.join('content/churches', `${n.id}.md`)
  const original = fs.readFileSync(file, 'utf8')
  const { text, removed } = removeParagraphs(original, 'History', key => sharedByKey.has(key), pointer(n.parish))
  if (removed === 0) continue
  changedFiles++
  removedParas += removed
  if (!DRY) fs.writeFileSync(file, text)
}

console.log(`${DRY ? '[dry run] ' : ''}Parish pages written: ${written.length}${written.length ? ' — ' + written.join(', ') : ''}`)
if (skipped.length) console.log(`Parish pages left as they are (already exist): ${skipped.join(', ')}`)
console.log(`${DRY ? '[dry run] ' : ''}Narratives changed: ${changedFiles}; paragraphs moved: ${removedParas}; distinct passages: ${shared.length}`)
