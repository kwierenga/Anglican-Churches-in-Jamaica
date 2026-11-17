import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'csv-parse/sync'
import { ChurchRow, ChurchRowSchema, MediaRow, MediaRowSchema, validParishes } from '../src/lib/schemas.js'
import { churchGeoFrom, type CureChurch, type CureInfo, type NearbyChurch } from '../src/lib/church.js'
import { FEATURED, GALLERY } from '../src/lib/featured.js'
import { isPointer } from './boilerplate-text.js'

const SRC = path.resolve('data/churches.csv')
const OUT = path.resolve('data/build')
const CONTENT_DIR = path.resolve('content/churches')
fs.mkdirSync(OUT, { recursive: true })

function warn(msg: string){ console.warn(`⚠️  ${msg}`) }
function err(msg: string){ console.error(`❌ ${msg}`) }

if(!fs.existsSync(SRC)){ err(`Missing ${SRC}. Create data/churches.csv first.`); process.exit(1) }

const csv = fs.readFileSync(SRC, 'utf8')
// relax_column_count so optional metadata columns (#3) can be added to the
// header and filled in for only some rows without padding every row. Required
// fields are still enforced by the Zod schema below.
const rows: any[] = parse(csv, { columns: true, skip_empty_lines: true, relax_column_count: true })

const seen = new Set<string>()
const valid: ChurchRow[] = []
let errors = 0

for(const r of rows){
  const z = ChurchRowSchema.safeParse(r)
  if(!z.success){
    errors++
    err(`Invalid row for id="${r.id ?? '(missing)'}"`)
    z.error.issues.forEach(i => warn(`  - ${i.path.join('.')}: ${i.message}`))
    continue
  }
  const row = z.data

  // Duplicate ID check
  if(seen.has(row.id)){ errors++; err(`Duplicate id "${row.id}"`); continue }
  seen.add(row.id)

  // Parish whitelist (soft warn if not recognized)
  if(!validParishes.has(row.parish)){
    warn(`Row id="${row.id}" uses unrecognized parish "${row.parish}". Check spelling.`)
  }

  // town feeds displayName, so a note in it ("Savanna-la-Mar (Parish Church)")
  // ends up in every title and search result.
  if (/[()]|\bDistrict\b/.test(row.town)) {
    warn(`Row id="${row.id}" town "${row.town}" holds a note — keep it to the place name`)
  }

  valid.push(row)
}

if(errors>0){
  err(`Aborting due to ${errors} error(s). Fix CSV and retry.`)
  process.exit(1)
}

// --- Display names -----------------------------------------------------------
// The ~300 churches share only ~118 distinct dedications ("St. Paul's" x15,
// "St. Matthew's" x12), so a bare `name` is ambiguous everywhere it stands on
// its own — search results, <title>, share cards, the clergy index. Disambiguate
// only where it's needed: unique dedications stay clean, shared ones take their
// town, and if the town still doesn't separate them the parish is appended too.
// Compared with apostrophes normalised: rows typed with a curly ’ were counted
// as unique, so "St. Agnes’" (Grange) and "St. Agnes'" (Priory) both stayed bare.
const nameKey = (v: ChurchRow) => v.name.replace(/[‘’]/g, "'")
const nameCount = new Map<string, number>()
for (const v of valid) nameCount.set(nameKey(v), (nameCount.get(nameKey(v)) ?? 0) + 1)

const isShared = (v: ChurchRow) => (nameCount.get(nameKey(v)) ?? 0) > 1
const withTown = (v: ChurchRow) => (v.town ? `${v.name}, ${v.town}` : `${v.name} (${v.parish})`)

const townCount = new Map<string, number>()
for (const v of valid) {
  if (!isShared(v)) continue
  const k = withTown(v)
  townCount.set(k, (townCount.get(k) ?? 0) + 1)
}

const displayNameById: Record<string, string> = {}
for (const v of valid) {
  if (!isShared(v)) { displayNameById[v.id] = v.name; continue }
  const t = withTown(v)
  displayNameById[v.id] = (townCount.get(t) ?? 0) > 1 ? `${t} (${v.parish})` : t
}

const disambiguated = valid.filter(v => displayNameById[v.id] !== v.name).length
console.log(`ℹ️  ${disambiguated}/${valid.length} churches share a dedication — disambiguated by town`)

// A display name that is still not unique means two churches are indistinguishable
// to a reader; surface it rather than shipping a silent collision.
const displayCount = new Map<string, number>()
for (const v of valid) displayCount.set(displayNameById[v.id], (displayCount.get(displayNameById[v.id]) ?? 0) + 1)
for (const [dn, n] of displayCount) if (n > 1) warn(`Display name "${dn}" is used by ${n} churches — add distinct towns in churches.csv`)

// --- Cures -------------------------------------------------------------------
// `cure` names the cure's first-listed church (scripts/sync-cures.ts). Every
// member must point at a row that exists and that points at itself, so the
// sister congregations are exactly the rows sharing the value.
const rowById = new Map(valid.map(v => [v.id, v]))
const cureMembers = new Map<string, ChurchRow[]>()
for (const v of valid) if (v.cure) (cureMembers.get(v.cure) ?? cureMembers.set(v.cure, []).get(v.cure)!).push(v)
let cureErrors = 0
for (const [head, members] of cureMembers) {
  const h = rowById.get(head)
  if (!h) { cureErrors++; err(`cure "${head}" of ${members.map(m => m.id).join(', ')} is not a church id`); continue }
  if (h.cure !== head) { cureErrors++; err(`cure head "${head}" must carry cure="${head}" (has "${h.cure ?? ''}")`) }
}
if (cureErrors > 0) { err(`Aborting due to ${cureErrors} cure error(s).`); process.exit(1) }

const cureChurch = (v: ChurchRow): CureChurch => ({ id: v.id, name: displayNameById[v.id] ?? v.name, town: v.town, parish: v.parish })
const cureById: Record<string, CureInfo> = {}
for (const [head, members] of cureMembers) {
  const h = rowById.get(head)!
  const rest = members.filter(m => m.id !== head).map(cureChurch).sort((a, b) => a.name.localeCompare(b.name))
  const info: CureInfo = { head: cureChurch(h), churches: [cureChurch(h), ...rest] }
  for (const m of members) cureById[m.id] = info
}
console.log(`ℹ️  ${Object.keys(cureById).length}/${valid.length} churches are in ${cureMembers.size} cures`)

// Emit media index
const MEDIA_SRC = path.resolve('data/media.csv')
type MediaByChurch = Record<string, MediaRow[]>
const mediaIndex: MediaByChurch = {}

if(fs.existsSync(MEDIA_SRC)){
  const mediaRows: any[] = parse(fs.readFileSync(MEDIA_SRC, 'utf8'), { columns: true, skip_empty_lines: true })
  for(const r of mediaRows){
    const z = MediaRowSchema.safeParse(r)
    if(!z.success){
      warn(`Skipping invalid media row for church_id="${r.church_id ?? '(missing)'}": ${z.error.issues.map(i=>i.message).join(', ')}`)
      continue
    }
    const row = z.data
    if(!mediaIndex[row.church_id]) mediaIndex[row.church_id] = []
    mediaIndex[row.church_id].push(row)
  }
  // Sort each church's media by order
  for(const id of Object.keys(mediaIndex))
    mediaIndex[id].sort((a,b)=>a.order - b.order)
}

fs.writeFileSync(path.join(OUT,'media-index.json'), JSON.stringify(mediaIndex))

// The homepage's curated tiles (src/lib/featured.ts) link straight to their
// churches, so they must resolve: every id to a church, and every gallery image
// to a media row of that church.
const publicId = (url: string) => (url.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '')
let featuredErrors = 0
for (const f of FEATURED) if (!seen.has(f.id)) { featuredErrors++; err(`Featured church "${f.id}" is not in churches.csv`) }
for (const g of GALLERY) {
  if (!seen.has(g.id)) { featuredErrors++; err(`Gallery church "${g.id}" is not in churches.csv`); continue }
  if (!(mediaIndex[g.id] ?? []).some(m => publicId(m.url) === g.img)) {
    featuredErrors++; err(`Gallery image "${g.img}" is not a media row of "${g.id}" — fix src/lib/featured.ts or data/media.csv`)
  }
}
if (featuredErrors > 0) { err(`Aborting due to ${featuredErrors} homepage tile error(s).`); process.exit(1) }

// --- Derived indices from narrative markdown ---------------------------------

type ArchStyle = 'georgian' | 'gothic_revival' | 'vernacular' | 'estate_chapel' | 'modernist'
type StyleIndex = Record<ArchStyle, string[]>
const styleIndex: StyleIndex = { georgian: [], gothic_revival: [], vernacular: [], estate_chapel: [], modernist: [] }
// Per-church architectural styles, injected into geo + search-index so the
// church page Key Facts panel can show them without an extra fetch.
const stylesById: Record<string, ArchStyle[]> = {}
// Narrative metrics — power the data-completeness dashboard. References and
// section counts are substance/sourcing signals (filler-resistant), unlike
// raw word count which is kept only as supplementary info.
const wordsById: Record<string, number> = {}
const refsById: Record<string, number> = {}
const sectionsById: Record<string, number> = {}
// Narrative text (without the References tail), for the shared-text measure below.
const bodyById: Record<string, string> = {}
// Clergy per church in the clergy index's order, for the per-church files.
const clergyByChurch: Record<string, string[]> = {}

interface NarrativeChurch {
  id: string
  name: string
  parish: string
  classification: ChurchRow['classification']
  status: ChurchRow['status']
  town: string
  styles: ArchStyle[]
  clergy: string[]
}
const narrativeIndex: NarrativeChurch[] = []

// Clergy-mention regex: capture "Rev. X", "Bishop X", "Archbishop X", "Archdeacon X",
// "Canon X", "Rt. Rev. X", "Very Revd. X" — two or three capitalised words after the title.
// Deliberately permissive; we post-filter against a common-word blocklist.
const CLERGY_RE = /\b((?:Rt\.?\s+Revd?|Very\s+Revd?|Revd?\.?|Rev\.?|Canon|Dean|Bishop|Archbishop|Archdeacon|Father|Mother|Sister)\.?)\s+([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+){1,3})/g

const CLERGY_BLOCKLIST = new Set([
  'Jamaica', 'London', 'Kingston', 'The', 'Our', 'His', 'Her', 'Of', 'In', 'At',
  'Act', 'Emancipation', 'Baptist', 'War', 'Church', 'God', 'Lord', 'Christ',
  'Holy Orders', 'Candidates', 'Canterbury', 'West Indies', 'Diocese', 'Native',
  'Anglican', 'Baptist Missionary', 'Archbishop of',
])

const STYLE_PATTERNS: Record<ArchStyle, RegExp> = {
  georgian: /\bgeorgian\b/i,
  gothic_revival: /\bgothic(?:\s+revival)?\b|\b(?:lancet|pointed\s+arch|buttress|flying\s+buttress|trefoil|quatrefoil|tracery|battlemented|crenellated)\b/i,
  vernacular: /\bvernacular\b|\blouvred\b|\bverandah\b|\btimber[-\s]?frame\b|\bshingle[d]?\s+roof\b|\bmasonry\s+(?:chapel|mission|church)\s+of\s+the\s+kind\b|\bmodest\s+masonry\s+(?:church|chapel|building)\b|\bmodest\s+(?:church|chapel)\s+of\s+the\s+kind\b|\bbuilt\s+by\s+the\s+anglican\s+diocese\s+(?:across|in)\s+rural\b|\bzinc\s+roof\b|\bgalvani[sz]ed\s+(?:roof|sheet)/i,
  // `chapels?`: the only narrative that uses the term says "typical of Jamaican
  // estate chapels", and the singular-only pattern left this style empty.
  estate_chapel: /\b(?:sugar|coffee)\s+estate\s+chapels?\b|\bestate\s+chapels?\b|\bplantation\s+chapels?\b|\bbuilt\s+(?:by|on)\s+the\s+(?:[A-Z][a-z]+\s+)?estate\b/i,
  modernist: /\bmodernist\b|\bconcrete\b.{0,30}\b(?:post[-\s]?war|mid[-\s]?century|1950s|1960s|1970s|modern)\b|\bpost[-\s]?independence\s+concrete\b|\b(?:reinforced\s+concrete|concrete\s+block|breeze\s+block|a[-\s]?frame)\b.{0,80}\b(?:church|chapel)|\b(?:1960s|1970s|1980s)\b.{0,40}\bchurch\b/i,
}

function extractStyles(text: string): ArchStyle[] {
  const out: ArchStyle[] = []
  for (const s of Object.keys(STYLE_PATTERNS) as ArchStyle[]) {
    if (STYLE_PATTERNS[s].test(text)) out.push(s)
  }
  return out
}

// JNHT-confirmed designations (Jamaica National Heritage Trust, jnht.com).
// These override the regex pass for the listed slugs — JNHT is authoritative
// on heritage-listed buildings and resolves cases where regex misclassifies,
// misses entirely, or where the building is a hybrid across periods.
//
// Plus date-inferred designations (era rules: <1830 Georgian; 1830–1880
// Gothic Revival; 1880–1920 Vernacular for missions/Gothic Revival for
// parish churches; 1920–1950 Vernacular; 1950+ Modernist) for churches
// where regex didn't catch a style but the narrative gives a build year.
const MANUAL_STYLE_OVERRIDES: Record<string, ArchStyle[]> = {
  // === JNHT-confirmed (authoritative) ===
  // Hybrid: round-headed AND pointed arches, classical quoins, medieval buttresses
  'st-jago-de-la-vega-the-cathedral-spanish-town-st-catherine': ['georgian', 'gothic_revival'],
  // Hybrid: yellow brick + battlements + pinnacles + classical elements
  'st-john-s-parish-church-black-river-st-elizabeth': ['georgian', 'gothic_revival'],
  // Hybrid: 1836 mid-19th c, brick + stone, four-storey tower
  'christ-church-parish-church-port-antonio-portland': ['georgian', 'gothic_revival'],
  // 1725 T-shaped, square battlemented tower (Georgian, not Gothic Revival)
  'hanover-parish-church-lucea-hanover': ['georgian'],
  // ~1715, "Georgian influences, quoins, castellations"
  'st-peter-s-church-alley-clarendon': ['georgian'],
  // Brick parish church, under construction in 1865, consecrated 1874
  'christ-church-morant-bay-st-thomas': ['gothic_revival'],
  // 1814 cut stone (English ballast), castellated clock tower
  'st-george-s-buff-bay-portland': ['georgian'],
  // 1795 colonial parish church
  'st-peter-s-parish-church-falmouth-trelawny': ['georgian'],

  // === Date-inferred ===
  // Pre-1830 -> Georgian Colonial
  'st-paul-s-chapelton-clarendon': ['georgian'],                          // 1664
  'st-cyprians-august-town-st-andrew': ['georgian'],                      // 1821
  'st-andrew-parish-church-half-way-tree-st-andrew': ['georgian'],        // 1664
  'st-james-parish-church-sam-sharpe-square-st-james': ['georgian'],      // 1775
  // 1830–1880 -> Gothic Revival
  'st-john-s-sligoville-st-catherine': ['gothic_revival'],                // 1838
  'st-augustine-s-mountainside-st-elizabeth': ['gothic_revival'],         // 1838
  'st-mary-parish-church-port-maria-st-mary': ['gothic_revival'],         // 1861
  'st-peter-s-petersfield-westmoreland': ['gothic_revival'],              // 1843
  // 1880–1920 -> Vernacular for small/mission, Gothic Revival for parish churches
  'st-michael-s-church-hannah-town-kingston': ['vernacular'],             // 1907
  'st-alban-s-kingston-kingston': ['vernacular'],                         // 1888
  'all-saints-west-branch-kingston': ['vernacular'],                      // 1907
  'church-of-the-good-shepherd-constant-spring-st-andrew': ['vernacular'],// 1918
  'st-philip-s-whitfield-town-st-andrew': ['vernacular'],                 // 1917
  'st-mary-s-malvern-st-elizabeth': ['vernacular'],                       // 1914
  'st-george-s-savanna-la-mar-parish-church-westmoreland': ['gothic_revival'], // 1903 (parish church)
  // 1920–1950 -> Vernacular
  'st-peter-s-pedro-plains-st-elizabeth': ['vernacular'],                 // 1941
  // 1950+ -> Modernist
  'st-luke-s-church-cross-roads-st-andrew': ['modernist'],                // 1980
}

const NAME_STOP_WORDS = new Set([
  'Kingston', 'Jamaica', 'London', 'England', 'Diocese', 'Parish', 'Church',
  'Cathedral', 'Chapel', 'Hall', 'School', 'College', 'Palace', 'Park',
  'Road', 'Street', 'Avenue', 'Bay', 'Town', 'Square', 'River', 'Hill',
  'Mountain', 'Valley', 'Rebellion', 'War', 'Emancipation', 'Abolition',
  'Christmas', 'Easter', 'Anglican', 'Baptist', 'Presbyterian', 'Catholic',
  'Wesleyan', 'Methodist', 'Council', 'Society', 'Brotherhood', 'Mission',
  'Native', 'House', 'Foundation',
])

function trimToName(name: string): string {
  const parts = name.split(/\s+/)
  const kept: string[] = []
  for (const p of parts) {
    if (NAME_STOP_WORDS.has(p.replace(/['\u2019]s$/, ''))) break
    if (!/^[A-Z]/.test(p)) break
    kept.push(p)
  }
  return kept.join(' ').trim().replace(/['\u2019]s$/, '')
}

function extractClergy(text: string): string[] {
  const seen = new Set<string>()
  // Only scan the narrative body, skipping the References section (which lists authors)
  let body = text.split(/^##\s+References\b/mi)[0]
  // Strip single-letter middle initials (e.g., 'David A.' -> 'David') so names
  // like 'Rev. David A. Reid' aren't truncated mid-pattern.
  body = body.replace(/(\s)[A-Z]\.(?=\s)/g, '$1')
  // Strip quoted or parenthesized nicknames (e.g., '"Tony"', '(Tony)') that
  // would otherwise interrupt the capitalised-name run.
  body = body.replace(/\s+["“][A-Z][A-Za-z'’-]*["”]/g, '')
  body = body.replace(/\s+\([A-Z][A-Za-z'’-]*\)/g, '')
  CLERGY_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = CLERGY_RE.exec(body)) !== null) {
    const title = m[1].replace(/\.$/, '')
    const rawName = m[2].trim()
    if (CLERGY_BLOCKLIST.has(rawName)) continue
    if (/^(?:January|February|March|April|May|June|July|August|September|October|November|December|Easter|Christmas|National)\b/.test(rawName)) continue
    const name = trimToName(rawName)
    // Must have at least a first+last name
    if (name.split(/\s+/).length < 2) continue
    const key = `${title} ${name}`
    seen.add(key)
  }
  return Array.from(seen).sort()
}

if (fs.existsSync(CONTENT_DIR)) {
  for (const v of valid) {
    const mdPath = path.join(CONTENT_DIR, `${v.id}.md`)
    if (!fs.existsSync(mdPath)) {
      narrativeIndex.push({
        id: v.id, name: displayNameById[v.id] ?? v.name, parish: v.parish, classification: v.classification,
        status: v.status, town: v.town, styles: [], clergy: [],
      })
      continue
    }
    const text = fs.readFileSync(mdPath, 'utf8')
    const styles = MANUAL_STYLE_OVERRIDES[v.id] ?? extractStyles(text)
    // Estate chapel only for chapels and churches: a cathedral, parish church or
    // mission whose narrative mentions an estate isn't itself an estate chapel.
    const filteredStyles = styles.filter(s => s !== 'estate_chapel' || v.classification === 'chapel' || v.classification === 'church')
    stylesById[v.id] = filteredStyles
    const body = text.split(/^##\s+References\b/mi)[0]
    bodyById[v.id] = body
    wordsById[v.id] = body.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_`>[\]]/g, ' ').split(/\s+/).filter(Boolean).length
    // References = list items in the References section; sections = content ## headings.
    const refsBlock = (text.split(/^##\s+References\b/mi)[1] ?? '').split(/^##\s+/m)[0]
    refsById[v.id] = (refsBlock.match(/^\s*[-*]\s+/gm) || []).length
    sectionsById[v.id] = [...text.matchAll(/^##\s+(.+)$/gm)]
      .map(m => m[1].trim())
      .filter(t => !/^(references|recent coverage|sources)\b/i.test(t)).length
    // Ruins are indexed too. They used to be left out of the style lists while
    // their church page still showed the style, linking to a list without them.
    for (const s of filteredStyles) styleIndex[s].push(v.id)
    narrativeIndex.push({
      id: v.id, name: displayNameById[v.id] ?? v.name, parish: v.parish, classification: v.classification,
      status: v.status, town: v.town, styles: filteredStyles, clergy: extractClergy(text),
    })
  }
  fs.writeFileSync(path.join(OUT, 'architecture-index.json'), JSON.stringify(styleIndex))

  // Clergy index: clergy-name -> [{ church-id, church-name, parish }]
  const clergyIndex: Record<string, Array<{ id: string; name: string; parish: string }>> = {}
  for (const c of narrativeIndex) {
    for (const name of c.clergy) {
      if (!clergyIndex[name]) clergyIndex[name] = []
      clergyIndex[name].push({ id: c.id, name: c.name, parish: c.parish })
    }
  }
  // Sorted by surname. Every capture is kept, single mentions included — the only
  // filtering is CLERGY_BLOCKLIST and trimToName in extractClergy, plus per-file dedupe.
  const clergyIndexSorted = Object.fromEntries(
    Object.entries(clergyIndex).sort(([a], [b]) => {
      // Sort by last token (surname)
      const la = a.split(/\s+/).pop()!
      const lb = b.split(/\s+/).pop()!
      return la.localeCompare(lb)
    })
  )
  fs.writeFileSync(path.join(OUT, 'clergy-index.json'), JSON.stringify(clergyIndexSorted))
  for (const [name, mentions] of Object.entries(clergyIndexSorted)) {
    for (const m of mentions) (clergyByChurch[m.id] ??= []).push(name)
  }

  console.log(`✅ Wrote architecture-index.json, clergy-index.json`)
}

// --- Shared text ---------------------------------------------------------------
// Island- and parish-level history was templated into many narratives word for
// word. The parish pages carry that story now (content/parishes); this measures
// what each narrative still shares, so the /data page can list it, and objects
// when a paragraph is repeated across many churches again.
const SHARED_MIN = 5
const normPara = (s: string) => s.replace(/\s+/g, ' ').trim()
const paraFiles = new Map<string, Set<string>>()
const parasById: Record<string, string[]> = {}
for (const [id, body] of Object.entries(bodyById)) {
  // Heading lines go first: a paragraph that follows "## History" with no blank
  // line between would otherwise be lumped in with the heading and dropped.
  // The pointer sentence to the parish page is shared on purpose and not counted.
  const paras = body.replace(/^#.*$/gm, '').split(/\n\s*\n/).map(normPara)
    .filter(p => p && p.split(' ').length >= 25 && !isPointer(p))
  parasById[id] = paras
  for (const p of paras) (paraFiles.get(p) ?? paraFiles.set(p, new Set()).get(p)!).add(id)
}
const sharedById: Record<string, number> = {}
for (const [id, paras] of Object.entries(parasById)) {
  const words = (p: string) => p.split(' ').length
  const total = paras.reduce((n, p) => n + words(p), 0)
  const shared = paras.filter(p => (paraFiles.get(p)?.size ?? 0) >= SHARED_MIN).reduce((n, p) => n + words(p), 0)
  sharedById[id] = total ? Math.round((100 * shared) / total) : 0
}
const repeated = [...paraFiles.values()].filter(f => f.size >= SHARED_MIN)
if (repeated.length) {
  const widest = Math.max(...repeated.map(f => f.size))
  warn(`${repeated.length} paragraph(s) appear word for word in ${SHARED_MIN}+ narratives (widest: ${widest}) — see npx tsx scripts/boilerplate-report.ts`)
}

// --- Nearby churches -----------------------------------------------------------
// The five nearest by great-circle distance, for each church page's Connections.
const toRad = (d: number) => (d * Math.PI) / 180
function kmBetween(a: ChurchRow, b: ChurchRow): number {
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const nearbyById: Record<string, NearbyChurch[]> = {}
for (const v of valid) {
  nearbyById[v.id] = valid
    .filter(o => o.id !== v.id)
    .map(o => ({ o, d: kmBetween(v, o) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5)
    .map(({ o, d }) => ({ id: o.id, name: displayNameById[o.id] ?? o.name, town: o.town, parish: o.parish, km: Math.round(d * 10) / 10 }))
}

// Optional structured metadata (#3) — only emitted when present in the CSV.
function meta(v: ChurchRow) {
  const images = mediaIndex[v.id]?.filter(m => m.type === 'image') ?? []
  return {
    displayName: displayNameById[v.id] ?? v.name,
    styles: stylesById[v.id] ?? [],
    photos: images.length,
    // Provenance gap, tracked so the maintainer punch-list can work it down.
    uncredited: images.filter(m => !m.credit?.trim()).length,
    words: wordsById[v.id] ?? 0,
    refs: refsById[v.id] ?? 0,
    sections: sectionsById[v.id] ?? 0,
    // Share of the narrative's words in paragraphs repeated across 5+ churches.
    shared: sharedById[v.id] ?? 0,
    // First photograph, so lists can show one without the whole media index.
    ...(images[0] ? { thumb: images[0].url } : {}),
    ...(v.founded != null ? { founded: v.founded } : {}),
    ...(v.built != null ? { built: v.built } : {}),
    ...(v.consecrated != null ? { consecrated: v.consecrated } : {}),
    ...(v.dates_source ? { dates_source: v.dates_source } : {}),
    ...(v.building_condition ? { building_condition: v.building_condition } : {}),
    ...(v.patron_saint ? { patron_saint: v.patron_saint } : {}),
    ...(v.heritage ? { heritage: v.heritage } : {}),
    ...(v.cure ? { cure: v.cure } : {}),
  }
}

const propsOf = (v: ChurchRow) => ({
  id: v.id, name: v.name, town: v.town,
  parish: v.parish, classification: v.classification, status: v.status,
  ...meta(v),
})

// Emit GeoJSON (after narrative processing so per-church styles are available).
// The site itself draws the map from the search index; this is the open-data copy.
const fc = {
  type: 'FeatureCollection',
  features: valid.map(v=>({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [v.lng, v.lat] },
    properties: propsOf(v),
  }))
}
fs.writeFileSync(path.join(OUT,'churches.geo.json'), JSON.stringify(fc))

// Emit search index: the catalogue every list, the map and search run on.
const searchIndex = valid.map(v=>({ ...propsOf(v), lat: v.lat, lng: v.lng }))
fs.writeFileSync(path.join(OUT,'search-index.json'), JSON.stringify(searchIndex))

// One file per church: everything its page needs beyond the narrative. A church
// page used to fetch the whole geo, media and clergy indices to show one entry.
const CHURCH_OUT = path.join(OUT, 'church')
fs.rmSync(CHURCH_OUT, { recursive: true, force: true })
fs.mkdirSync(CHURCH_OUT, { recursive: true })
for (const v of valid) {
  const data = {
    geo: churchGeoFrom(propsOf(v), v.lng, v.lat),
    media: mediaIndex[v.id] ?? [],
    clergy: clergyByChurch[v.id] ?? [],
    nearby: nearbyById[v.id] ?? [],
    cure: cureById[v.id] ?? null,
  }
  fs.writeFileSync(path.join(CHURCH_OUT, `${v.id}.json`), JSON.stringify(data))
}

console.log(`✅ Wrote ${valid.length} features → churches.geo.json, search-index.json, media-index.json, church/*.json`)
