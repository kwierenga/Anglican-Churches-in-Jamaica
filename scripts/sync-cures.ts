/**
 * Fill the `cure` column of data/churches.csv from the diocesan directory.
 *
 *   npx tsx scripts/sync-cures.ts                 # report: fetches the three region pages
 *   npx tsx scripts/sync-cures.ts --from <dir>    # report, from saved pages (<region>-<id>.html)
 *   npx tsx scripts/sync-cures.ts --apply         # write the column (add --from to use saved pages)
 *
 * The Diocese lists every active congregation under its cure: the first column
 * of each region's table holds the cure's church or churches (where the rector
 * is based), the second its missions and chapels of ease. `cure` holds the id
 * of the cure's first-listed church for every member of the cure, that church
 * included, so the sister congregations are simply the rows sharing a value.
 *
 * Directory names are matched to CSV rows by town and dedication; the spellings
 * the two disagree on are in ALIASES. Churches the directory no longer lists
 * (ruins, closed missions, historic rows) keep an empty `cure`. The report says
 * what matched, what did not, and where the directory and the CSV disagree on
 * a church's name or status, so those can be looked into by hand.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'
import { stringify } from 'csv-stringify/sync'
import * as cheerio from 'cheerio'

const CSV = path.resolve('data/churches.csv')
const APPLY = process.argv.includes('--apply')
const fromIdx = process.argv.indexOf('--from')
const FROM = fromIdx >= 0 ? process.argv[fromIdx + 1] : null

const REGIONS = [
  { key: 'kingston', id: 633, name: 'Kingston Region' },
  { key: 'mandeville', id: 634, name: 'Mandeville Region' },
  { key: 'montegobay', id: 648, name: 'Montego Bay Region' },
]
const UA = 'Mozilla/5.0 (compatible; AnglicanChurchesJamaica/1.0; +https://kwierenga.github.io/Anglican-Churches-in-Jamaica/)'

/**
 * Directory spellings that town-and-dedication matching cannot resolve, keyed
 * by the normalised entry text ("st mary s molynes road"). Each is a church the
 * directory names differently from churches.csv.
 */
const ALIASES: Record<string, string> = {
  'st thomas the apostle kingston parish church': 'kingston-parish-church-st-thomas-the-apostle-kingston-parade-king-st-kingston',
  'st andrew parish church': 'st-andrew-parish-church-half-way-tree-st-andrew',
  'church of the good shepherd': 'church-of-the-good-shepherd-constant-spring-st-andrew',
  'the cathedral of st jago de la vega spanish town': 'st-jago-de-la-vega-the-cathedral-spanish-town-st-catherine',
  'the church of reconciliation bridgeport': 'church-of-reconciliation-portmore-st-catherine',
  // The parish church of Hanover is listed under its dedication.
  'st mary s lucea': 'hanover-parish-church-lucea-hanover',
  // 99 Molynes Road is St. Mary the Virgin, Marverly.
  'st mary s molynes road': 'st-mary-the-virgin-marverly-st-andrew',
  // Meadowbrook is the Transfiguration's address; our row is filed under Havendale.
  'church of the transfiguration meadowbrook': 'church-of-the-transfiguration-havendale-st-andrew',
  'st john s merrivale': 'st-john-s-merrivale-st-andrew',
  // Spaulding / Spalding.
  'st paul s spaulding': 'st-paul-s-spalding-manchester',
  // The directory's Christ Church, Marley is the church at Adelphi (Falmouth cure).
  'christ church marley': 'christ-church-adelphi-st-james',
  // St. Martin's, Mount Trinity (Retirement) is our Accompong row — the sign reads Mount Trinity.
  'st martin s mount trinity retirement': 'st-martin-s-accompong-st-elizabeth',
  'st andrew s marle hill': 'st-andrew-s-marley-hill-st-catherine',
  // Good Hope is the district; the chapel stands just outside Kellitts.
  'st bartholomew s good hope': 'st-bartholomew-s-kellitts-clarendon',
  'st joseph s belevedere': 'st-joseph-s-belvedere-portland',
  'st barnabas duncans': 'st-barnabas-duncan-trelawny',
  'st alban s stanmore': 'st-alban-s-stanmore-hill-st-elizabeth',
  // The directory lists St. Paul's at Windsor Forest; our row (and narrative) say St. John's.
  'st paul s windsor forest': 'st-john-s-windsor-forrest-portland',
}

/** Directory entries that are not Jamaican parish churches of this catalogue. */
const IGNORE = new Set(['st george s grand cayman', 'u w i chapel'])

// ── Text helpers ──────────────────────────────────────────────────────
const norm = (s: string) =>
  s.toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\bmt\b/g, 'mount')
    .replace(/\s+/g, ' ')
    .trim()

/** A town as a bare key: "Guy's Hill" / "Guys Hill" / "guyshill" all meet. */
const townKey = (s: string) => norm(s).replace(/\bthe\b/g, '').replace(/ /g, '')

const STOP = new Set(['st', 'ss', 'saint', 'the', 'church', 'of', 'parish', 'chapel', 'cure', 'and', 's', 'c', 'e',
  'mission', 'old', 'ruin', 'ruins', 'ease', 'all', 'angels', 'virgin', 'apostle', 'evangelist', 'baptist', 'divine', 'hippo'])
/** The dedication's distinctive words: "St. Bartholomew's" -> ["bartholomew"]. */
const nameTokens = (s: string) => norm(s).split(' ').filter(t => t && !STOP.has(t))

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
/** "philip"/"phillip", "mattew"/"matthew", "georges"/"george" are the same dedication. */
const sameToken = (a: string, b: string) =>
  a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))) || editDistance(a, b) <= 1

// ── Directory parsing ─────────────────────────────────────────────────
interface Entry { raw: string; name: string; town: string }
interface Cure { region: string; deanery: string; heads: Entry[]; missions: Entry[] }

/** Does a line start a new church, or continue the previous one's town? */
const startsEntry = (line: string) =>
  /^(st\b|ss\b|saint\b|the\b|church\b|holy\b|all\b|christ\b|transfiguration\b|epiphany\b|mary\b|cathedral\b|u w i\b)/.test(norm(line))

function splitEntries(cellText: string): Entry[] {
  const lines = cellText
    .replace(/[A-Z.\s]+DEANERY/g, '')
    .split('\n')
    // "St. Augustine's – Mount Felix C/E St. Stephen's – Thornton" shares a line.
    .flatMap(l => l.split(/(?<=\bC\/E)\s+(?=\S)/))
    .map(l => l.replace(/^\s*\d+\.\s*/, '').replace(/\bC\/E\b/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  // A line continues the one before it when that line has no town yet ("The
  // Church of Reconciliation" / "Bridgeport") or ends in a slash ("Belmore
  // Castle/" / "Quickstep"). Otherwise every line is a church of its own, even
  // one named only by its place ("Peckham C/E", "Boundbrook C/E").
  const hasTown = (s: string) => /–|-\s|'-/.test(s)
  const merged: string[] = []
  for (const l of lines) {
    const prev = merged[merged.length - 1]
    if (prev && !startsEntry(l) && (!hasTown(prev) || prev.endsWith('/'))) merged[merged.length - 1] = prev + ' ' + l
    else merged.push(l)
  }
  return merged.map(raw => {
    // Name and town are separated by an en dash, or a hyphen followed by a space.
    const m = raw.match(/^(.*?)\s*(?:–|-(?=\s)|(?<=')-)\s*(.*)$/)
    let name = (m ? m[1] : raw).replace(/\bcure\b/i, '').trim()
    let town = m ? m[2].trim() : ''
    if (!m) {
      const w = raw.split(' ')
      if (w.length >= 3 && /^(st|ss|all|holy)\b/i.test(raw)) {
        // "St. Helena's Sheffield", "All Saints Meylersfield": the last word(s) are the town.
        name = w.slice(0, 2).join(' '); town = w.slice(2).join(' ')
      } else if (!startsEntry(raw)) {
        // "Peckham", "Harry Watch", "Boundbrook": the church is known by its place alone.
        name = ''; town = raw
      }
    }
    return { raw, name, town: town.replace(/\/$/, '').trim() }
  })
}

function parseRegion(html: string, region: string): Cure[] {
  const $ = cheerio.load(html)
  const table = $('table').first()
  const cures: Cure[] = []
  let deanery = ''
  table.find('tr').each((_, tr) => {
    const cells = $(tr).find('td,th').map((__, td) => {
      $(td).find('br').replaceWith('\n')
      return $(td).text()
    }).get()
    if (cells.length < 2) return
    const first = cells[0]
    const d = first.match(/([A-Z.\s]+?)\s*DEANERY/)
    if (d) deanery = d[1].trim()
    if (/CURES\/ CHURCHES/i.test(first)) return
    const heads = splitEntries(first)
    if (!heads.length) return
    const missions = splitEntries(cells[1])
    // A cure's churches are numbered ("3. St. Bartholomew's – Frankfield"); a row
    // without a number carries on the cure above it (Crofts Hill's second row).
    const prev = cures[cures.length - 1]
    if (prev && !/^\s*\d+\./.test(first.replace(/[A-Z.\s]+DEANERY/g, '').trim())) {
      prev.heads.push(...heads); prev.missions.push(...missions)
      return
    }
    cures.push({ region, deanery, heads, missions })
  })
  return cures
}

async function loadRegion(r: typeof REGIONS[number]): Promise<string> {
  if (FROM) return fs.readFileSync(path.join(FROM, `${r.key}-${r.id}.html`), 'utf8')
  const res = await fetch(`https://www.anglicandioceseja.org/?page_id=${r.id}`, { headers: { 'user-agent': UA } })
  if (!res.ok) throw new Error(`${r.name}: HTTP ${res.status}`)
  return res.text()
}

// ── Matching ──────────────────────────────────────────────────────────
interface Row { id: string; name: string; town: string; parish: string; status: string; cure?: string; [k: string]: string | undefined }

function match(e: Entry, rows: Row[]): { id: string | null; note?: string; candidates?: string[] } {
  const key = norm(e.raw)
  if (IGNORE.has(key)) return { id: null, note: 'ignored' }
  if (ALIASES[key]) return { id: ALIASES[key] }
  if (!e.town) return { id: null, note: 'no town in entry' }
  const tk = townKey(e.town)
  const byTown = rows.map(r => {
    const rk = townKey(r.town)
    const score = rk === tk ? 3 : (rk.length >= 4 && tk.length >= 4 && (rk.includes(tk) || tk.includes(rk))) ? 2 : 0
    return { r, score }
  }).filter(x => x.score > 0)
  if (!byTown.length) return { id: null, note: 'no church in that town' }
  const want = nameTokens(e.name)
  const scored = byTown.map(x => {
    const have = nameTokens(x.r.name)
    const names = have.filter(t => want.some(w => sameToken(t, w))).length
    // Both sides name a dedication and they disagree: a different church in
    // the same town (St. Paul's, Greater Portmore is not the Church of Reconciliation).
    const conflict = want.length > 0 && have.length > 0 && names === 0
    return { ...x, names, conflict }
  }).filter(x => !x.conflict)
  if (!scored.length) return { id: null, note: `no church of that name in that town [${byTown.map(x => x.r.id).join(', ')}]` }
  const best = Math.max(...scored.map(x => x.score))
  let top = scored.filter(x => x.score === best)
  if (top.length > 1) top = top.filter(x => x.names > 0)
  if (top.length === 1) return { id: top[0].r.id }
  return { id: null, note: 'ambiguous', candidates: scored.map(x => x.r.id) }
}

// ── Main ──────────────────────────────────────────────────────────────
const rows: Row[] = parse(fs.readFileSync(CSV, 'utf8'), { columns: true, skip_empty_lines: true, relax_column_count: true })
const byId = new Map(rows.map(r => [r.id, r]))

const cures: Cure[] = []
for (const r of REGIONS) cures.push(...parseRegion(await loadRegion(r), r.name))

const assigned = new Map<string, { cure: string; role: 'cure church' | 'mission'; via: string }>()
const problems: string[] = []
let entries = 0, matched = 0
for (const c of cures) {
  const members: { e: Entry; role: 'cure church' | 'mission' }[] = [
    ...c.heads.map(e => ({ e, role: 'cure church' as const })),
    ...c.missions.map(e => ({ e, role: 'mission' as const })),
  ]
  const resolved = members.map(m => ({ ...m, hit: match(m.e, rows) }))
  const head = resolved.find(m => m.role === 'cure church' && m.hit.id)
  const label = `${c.heads[0]?.raw ?? '?'} (${c.deanery} Deanery)`
  if (!head) { problems.push(`CURE SKIPPED — no cure church matched: ${label}`); continue }
  for (const m of resolved) {
    entries++
    if (m.hit.note === 'ignored') continue
    if (!m.hit.id) {
      problems.push(`UNMATCHED ${m.role}: "${m.e.raw}" in ${label} — ${m.hit.note}${m.hit.candidates ? ' [' + m.hit.candidates.join(', ') + ']' : ''}`)
      continue
    }
    matched++
    const row = byId.get(m.hit.id)!
    if (m.hit.note) problems.push(`NAME ${m.hit.id}: ${m.hit.note}`)
    if (row.status !== 'active') problems.push(`STATUS ${m.hit.id}: listed as a ${m.role} of ${c.heads[0].raw}, but status is "${row.status}"`)
    if (assigned.has(m.hit.id)) problems.push(`TWICE ${m.hit.id}: already assigned to ${assigned.get(m.hit.id)!.cure}, also in ${label}`)
    assigned.set(m.hit.id, { cure: head.hit.id!, role: m.role, via: m.e.raw })
  }
}

const unlisted = rows.filter(r => !assigned.has(r.id))
console.log(`Cures parsed: ${cures.length}; directory entries: ${entries}; matched: ${matched}; CSV churches not in the directory: ${unlisted.length}`)
console.log('\n── Problems ──')
for (const p of problems) console.log('  ' + p)
console.log('\n── CSV churches with no directory entry (cure stays empty) ──')
for (const r of unlisted) console.log(`  ${r.id} [${r.status}]`)

// Changes against the current column
const changes = rows.filter(r => (r.cure ?? '') !== (assigned.get(r.id)?.cure ?? ''))
console.log(`\nColumn changes: ${changes.length}`)
for (const r of changes.slice(0, 400)) console.log(`  ${r.id}: "${r.cure ?? ''}" -> "${assigned.get(r.id)?.cure ?? ''}"`)

if (APPLY) {
  const header = Object.keys(rows[0])
  if (!header.includes('cure')) header.push('cure')
  for (const r of rows) r.cure = assigned.get(r.id)?.cure ?? ''
  fs.writeFileSync(CSV, stringify(rows, { header: true, columns: header }))
  console.log(`\n✅ Wrote ${CSV}`)
} else {
  console.log('\n(dry run — pass --apply to write the column)')
}
