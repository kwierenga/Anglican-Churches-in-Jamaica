/**
 * Maintainer report on repeated text across the church narratives.
 *
 *   npx tsx scripts/boilerplate-report.ts
 *
 * Writes boilerplate-report.md: paragraphs that appear word for word in
 * several narratives, sentences that recur across many, and the churches whose
 * narratives are mostly shared text. Read-only; scripts/move-boilerplate.ts
 * moves whole shared paragraphs to the parish pages.
 */
import fs from 'node:fs'
import { findShared, isPointer, normalise, readNarratives, readRows, SHARED_MIN, wordCount } from './boilerplate-text'

const rows = readRows()
const narratives = readNarratives(rows)
const shared = findShared(narratives)

// Sentences recurring in many files — the templating that survives inside
// otherwise church-specific paragraphs.
const SENTENCE_MIN = 10
const sentenceFiles = new Map<string, Set<string>>()
for (const n of narratives) {
  for (const s of n.sections) {
    if (/^(references|recent coverage|sources)\b/i.test(s.title)) continue
    for (const p of s.paragraphs) {
      if (isPointer(p)) continue
      for (const raw of normalise(p).split(/(?<=[.!?])\s+(?=[A-Z*(])/)) {
        if (wordCount(raw) < 8) continue
        ;(sentenceFiles.get(raw) ?? sentenceFiles.set(raw, new Set()).get(raw)!).add(n.id)
      }
    }
  }
}
const sentences = [...sentenceFiles.entries()].filter(([, f]) => f.size >= SENTENCE_MIN).sort((a, b) => b[1].size - a[1].size)

// Per-church share of words in shared paragraphs.
const sharedKeys = new Set(shared.map(s => s.key))
const perChurch = narratives.map(n => {
  let total = 0, inShared = 0
  for (const s of n.sections) {
    if (/^(references|recent coverage|sources)\b/i.test(s.title)) continue
    for (const p of s.paragraphs) {
      const w = wordCount(p)
      total += w
      if (sharedKeys.has(normalise(p))) inShared += w
    }
  }
  return { id: n.id, parish: n.parish, pct: total ? Math.round((100 * inShared) / total) : 0, total }
}).sort((a, b) => b.pct - a.pct)

const totalWords = perChurch.reduce((a, c) => a + c.total, 0)
const sharedWords = shared.reduce((a, s) => a + wordCount(s.text) * s.files.length, 0)

const lines: string[] = []
lines.push('# Boilerplate report', '')
lines.push(`Generated ${new Date().toISOString().slice(0, 10)} by \`npx tsx scripts/boilerplate-report.ts\`.`, '')
lines.push(`- ${narratives.length} narratives, ${totalWords.toLocaleString()} words outside the References sections.`)
lines.push(`- ${shared.length} paragraphs appear word for word in ${SHARED_MIN}+ narratives, accounting for ${sharedWords.toLocaleString()} words (${(100 * sharedWords / totalWords).toFixed(1)}%).`)
lines.push(`- ${sentences.length} sentences recur in ${SENTENCE_MIN}+ narratives.`, '')
lines.push('Whole shared paragraphs in History sections can be moved to the parish pages with `npx tsx scripts/move-boilerplate.ts`. Shared sentences inside otherwise specific paragraphs need an editorial pass.', '')

lines.push('## Shared paragraphs', '')
lines.push('| Files | Parishes | Section | Opening |', '|---:|---|---|---|')
for (const s of shared) {
  lines.push(`| ${s.files.length} | ${s.parishes.join(', ')} | ${s.sections.join(', ')} | ${normalise(s.text).replace(/\|/g, '\\|').slice(0, 110)}… |`)
}
lines.push('')
for (const s of shared) {
  lines.push(`<details><summary>${s.files.length} files — ${normalise(s.text).slice(0, 80)}…</summary>`, '')
  lines.push(s.text, '')
  lines.push(`Files: ${s.files.map(f => `\`${f}\``).join(', ')}`, '', '</details>', '')
}

lines.push('## Shared sentences', '')
lines.push('| Files | Sentence |', '|---:|---|')
for (const [sentence, files] of sentences) lines.push(`| ${files.size} | ${sentence.replace(/\|/g, '\\|')} |`)
lines.push('')

lines.push('## Narratives by share of repeated text', '')
lines.push('| Church | Parish | Shared | Words |', '|---|---|---:|---:|')
for (const c of perChurch.slice(0, 40)) lines.push(`| ${c.id} | ${c.parish} | ${c.pct}% | ${c.total} |`)
lines.push('')

fs.writeFileSync('boilerplate-report.md', lines.join('\n'))
console.log(`✅ boilerplate-report.md: ${shared.length} shared paragraphs (${(100 * sharedWords / totalWords).toFixed(1)}% of words), ${sentences.length} shared sentences`)
