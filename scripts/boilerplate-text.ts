/**
 * Shared helpers for the boilerplate scripts: how a narrative is split into
 * sections and paragraphs, and how paragraphs are compared.
 *
 * Narratives were drafted from a template, so the same island- and
 * parish-level history recurs word for word in dozens of files. These helpers
 * find it. "Shared" means the paragraph, with whitespace collapsed, is
 * identical in at least SHARED_MIN narratives.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'

export const CONTENT = path.resolve('content/churches')
export const SHARED_MIN = 5
/** Shorter paragraphs are headings' bold lines, captions and the like. */
export const MIN_WORDS = 25

export interface Row { id: string; name: string; parish: string; town: string }

export function readRows(): Row[] {
  const rows: any[] = parse(fs.readFileSync(path.resolve('data/churches.csv'), 'utf8'), {
    columns: true, skip_empty_lines: true, relax_column_count: true,
  })
  return rows.map(r => ({ id: r.id, name: r.name, parish: r.parish, town: r.town }))
}

export const normalise = (s: string) => s.replace(/\s+/g, ' ').trim()
export const wordCount = (s: string) => normalise(s).split(' ').filter(Boolean).length

/**
 * How the sentence move-boilerplate leaves in a narrative begins. It points to
 * the parish page where the shared history now lives, so it is repeated by
 * design; the shared-text measures here and in build-data leave it out.
 */
export const POINTER_PREFIX = "*The parish's wider story"
export const isPointer = (paragraph: string) => normalise(paragraph).startsWith(POINTER_PREFIX)

export interface Section {
  /** Heading text without the "## " — '' for the part before the first heading. */
  title: string
  /** The heading line itself, or '' — kept verbatim for writing back. */
  headingLine: string
  /** Original paragraph blocks, verbatim, blank-line separated. */
  paragraphs: string[]
}

/**
 * Split a narrative into sections at "## " headings, and each section into
 * paragraphs at blank lines. Church files sometimes pad blank lines with
 * spaces, so the paragraph split tolerates whitespace-only lines. Text is kept
 * verbatim so a file can be reassembled with only the intended changes.
 */
export function splitSections(text: string): Section[] {
  const sections: Section[] = []
  let current: Section = { title: '', headingLine: '', paragraphs: [] }
  let buffer: string[] = []
  const flush = () => {
    const block = buffer.join('\n').replace(/^\s*\n|\n\s*$/g, '')
    if (block.trim()) current.paragraphs.push(block)
    buffer = []
  }
  for (const line of text.split('\n')) {
    if (/^##\s+/.test(line)) {
      flush()
      sections.push(current)
      current = { title: line.replace(/^##\s+/, '').trim(), headingLine: line, paragraphs: [] }
    } else if (line.trim() === '') {
      flush()
    } else {
      buffer.push(line)
    }
  }
  flush()
  sections.push(current)
  return sections
}

/**
 * Remove the paragraphs of one section that `isShared` recognises, putting
 * `pointer` where the first one stood. Works line by line on the original
 * text so everything else — including the files' whitespace-padded blank
 * lines — is written back untouched, and the diff shows only the move.
 */
export function removeParagraphs(
  text: string, section: string, isShared: (key: string) => boolean, pointer: string,
): { text: string; removed: number } {
  const lines = text.split('\n')
  const out: string[] = []
  const wanted = section.toLowerCase()
  let current = ''
  let removed = 0
  let pointed = false
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (/^##\s+/.test(line)) {
      current = line.replace(/^##\s+/, '').trim().toLowerCase()
      out.push(line); i++; continue
    }
    if (line.trim() === '') { out.push(line); i++; continue }
    let j = i
    while (j < lines.length && lines[j].trim() !== '' && !/^##\s+/.test(lines[j])) j++
    const para = lines.slice(i, j)
    if (current === wanted && isShared(normalise(para.join('\n')))) {
      removed++
      if (!pointed) {
        out.push(pointer)
        pointed = true
      } else {
        // Drop the blank lines that followed it, so no double gap is left.
        while (j < lines.length && lines[j].trim() === '') j++
      }
      i = j
      continue
    }
    out.push(...para)
    i = j
  }
  return { text: out.join('\n'), removed }
}

export interface Narrative { id: string; parish: string; sections: Section[] }

export function readNarratives(rows: Row[]): Narrative[] {
  const out: Narrative[] = []
  for (const r of rows) {
    const p = path.join(CONTENT, `${r.id}.md`)
    if (!fs.existsSync(p)) continue
    out.push({ id: r.id, parish: r.parish, sections: splitSections(fs.readFileSync(p, 'utf8')) })
  }
  return out
}

export interface SharedParagraph {
  key: string
  /** One verbatim original, for writing out. */
  text: string
  /** Church ids carrying it. */
  files: string[]
  parishes: string[]
  /** Section titles it appears under. */
  sections: string[]
  /** Mean index within its section — orders the parish page. */
  position: number
}

/** Every paragraph of MIN_WORDS+ words that appears in SHARED_MIN+ narratives. */
export function findShared(narratives: Narrative[], onlySection?: string): SharedParagraph[] {
  const byKey = new Map<string, SharedParagraph & { positions: number[] }>()
  for (const n of narratives) {
    for (const s of n.sections) {
      if (onlySection && s.title.toLowerCase() !== onlySection.toLowerCase()) continue
      if (/^(references|recent coverage|sources)\b/i.test(s.title)) continue
      s.paragraphs.forEach((p, i) => {
        if (p.startsWith('#') || wordCount(p) < MIN_WORDS || isPointer(p)) return
        const key = normalise(p)
        let e = byKey.get(key)
        if (!e) {
          e = { key, text: p, files: [], parishes: [], sections: [], position: 0, positions: [] }
          byKey.set(key, e)
        }
        e.files.push(n.id)
        if (!e.parishes.includes(n.parish)) e.parishes.push(n.parish)
        if (!e.sections.includes(s.title)) e.sections.push(s.title)
        e.positions.push(i)
      })
    }
  }
  return [...byKey.values()]
    .filter(e => e.files.length >= SHARED_MIN)
    .map(({ positions, ...e }) => ({ ...e, position: positions.reduce((a, b) => a + b, 0) / positions.length }))
    .sort((a, b) => b.files.length - a.files.length)
}
