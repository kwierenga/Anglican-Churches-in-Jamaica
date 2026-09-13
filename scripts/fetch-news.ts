/**
 * Scrapes events and news from multiple sources into a unified feed.
 *
 * Sources:
 *   1. Anglican Diocese of Jamaica (anglicandioceseja.org)
 *   2. Jamaica Gleaner — Anglican/church coverage, via Google News RSS
 *
 * Retired: Anglican Communion News Service (anglicannews.org). Its news index
 * returns 403 to non-browser clients regardless of User-Agent, and it publishes
 * no working RSS, so the scraper contributed nothing while the site still
 * advertised it as a source. Removed rather than left failing silently.
 *
 * Lifecycle:
 *   - Items with date > today       → shown as Events (upcoming)
 *   - Items with date <= today       → shown as News  (past)
 *   - Items older than 6 months      → retired (removed)
 *   - Items more than 6 months ahead → excluded
 *   - Items with no date             → excluded (they could never retire)
 *
 * Persistence: the deploy workflow runs this before every build but never
 * commits the result, so the repo's data/feed.json holds only hand-written items
 * and whatever was last fetched locally. Merging against that alone meant a
 * scraped article vanished from the site as soon as it dropped off the Diocese's
 * /news page or out of the Google News results — months inside its window. So
 * each run also carries forward the scraped items of the feed currently deployed.
 * Hand-written items (no URL) come only from the repo: delete one there and it
 * leaves the site on the next deploy.
 *
 * Also writes data/feed-meta.json — run timestamp and per-source health — so the
 * News page can say when the feed was last checked instead of silently ageing.
 *
 * Usage: npx tsx scripts/fetch-news.ts
 */
import * as cheerio from 'cheerio'
import { writeFileSync, readFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FEED_FILE = join(__dirname, '..', 'data', 'feed.json')
const META_FILE = join(__dirname, '..', 'data', 'feed-meta.json')
/** The live feed. Origin and base must match scripts/prerender.ts. */
const DEPLOYED_FEED_URL = 'https://kwierenga.github.io/Anglican-Churches-in-Jamaica/data/feed.json'
const SIX_MONTHS_MS = 6 * 30 * 24 * 60 * 60 * 1000

const DIOCESE_SOURCE = 'Anglican Diocese of Jamaica'
const GLEANER_SOURCE = 'Jamaica Gleaner'

interface SourceHealth {
  name: string
  ok: boolean
  items: number
  note?: string
}
const health: SourceHealth[] = []

interface FeedItem {
  id: string
  date: string
  title: string
  summary: string
  report: string
  category: string
  parish: string | null
  source: string
  url: string
}

/** Scraper-owned: it has an article URL and came from one of the live sources. */
function isScraped(item: FeedItem): boolean {
  return Boolean(item.url) && (item.source === DIOCESE_SOURCE || item.source === GLEANER_SOURCE)
}

// ── Date utilities ──────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')

/** YYYY-MM-DD in Jamaica, where everything in the feed happens. */
function jamaicaDate(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Jamaica' })
}

function parseDate(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  if (!trimmed) return ''
  // ISO date, or a WordPress local timestamp ('2026-04-05T06:00:00'): already the site's calendar date.
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
  // 'May 19, 2026' / 'May 2026': a calendar date with no time of day. Read its
  // parts instead of round-tripping through a timezone, which moved it back a
  // day whenever the script ran east of UTC.
  const cal = trimmed.match(/^([A-Za-z]+)\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(\d{4})$/)
  if (cal) {
    const month = new Date(`${cal[1]} 1, 2000`).getMonth()
    if (!isNaN(month)) return `${cal[3]}-${pad(month + 1)}-${pad(Number(cal[2] ?? 1))}`
  }
  // A timestamp with a zone (an RSS pubDate): the date it was in Jamaica.
  const d = new Date(trimmed)
  return isNaN(d.getTime()) ? '' : jamaicaDate(d)
}

function isWithinWindow(dateStr: string): boolean {
  // Undated items used to be kept forever — and rendered as "Invalid Date".
  if (!dateStr) return false
  const d = new Date(dateStr).getTime()
  if (isNaN(d)) return false
  const now = Date.now()
  return d >= now - SIX_MONTHS_MS && d <= now + SIX_MONTHS_MS
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
}

// ── Source 1: Anglican Diocese of Jamaica ────────────────────────────────────

const DIOCESE_URL = 'https://www.anglicandioceseja.org'

const NON_ARTICLE = [
  '/about-us/', '/our-ministries/', '/facilities/', '/the-anglican-communion/',
  '/contact-us/', '/resources/', '/schools/', '/youth-ministry/',
  '/donate', '/privacy', '/terms', '/category/', '/tag/', '/page/',
  '/education-youth/', '/cycle-of-prayer/', '/baptism/', '/confirmation/',
  '/stewardship/', '/anglican-youth/', '/brotherhood/', '/mothers-union/',
  '/supplementary-ministry', '/vision-purpose', '/churches-by-parish',
  '/find-a-church', '/the-anglican-2/', '/pdf-resource/',
  '/cathedral-chapter', '/clerical-directory', '/property-db', '/property-database',
  '/worship-resources', '/spiritual-path', '/brochures', '/bookmarker',
  '/200th-anniversary', '/bible-study', '/lenten', '/advent',
  '/back-to-school', '/restore-hope', '/anglican-brochures',
  '/our-spiritual-path', '/worship-resources', '/links/'
]

function isArticleUrl(url: string): boolean {
  const path = new URL(url).pathname
  if (path === '/' || path === '/news/' || path === '/news') return false
  return !NON_ARTICLE.some(seg => path.includes(seg))
}

/**
 * An article's publication date, from the site's WordPress REST API. The
 * Diocese's article pages don't print a date, and the old fallback — the first
 * "Month YYYY" anywhere on the page — found the sidebar's archive list instead,
 * so unrelated posts shared one wrong date (the Easter message and the letter
 * after Hurricane Melissa both became 1 May 2026).
 */
async function fetchWordPressDate(url: string): Promise<string> {
  const slug = new URL(url).pathname.split('/').filter(Boolean).pop()
  if (!slug) return ''
  for (const type of ['posts', 'pages']) {
    try {
      const r = await fetch(`${DIOCESE_URL}/wp-json/wp/v2/${type}?slug=${encodeURIComponent(slug)}&_fields=date`, {
        signal: AbortSignal.timeout(10000),
      })
      if (!r.ok) continue
      const rows = await r.json() as { date?: string }[]
      if (Array.isArray(rows) && rows[0]?.date) return parseDate(rows[0].date)
    } catch { /* try the next post type */ }
  }
  return ''
}

async function fetchArticleDetails(url: string): Promise<{ date: string; summary: string; category: string }> {
  const apiDate = await fetchWordPressDate(url)
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) })
    if (!r.ok) return { date: apiDate, summary: '', category: '' }
    const html = await r.text()
    const $ = cheerio.load(html)

    // Beyond the API, trust only markup that labels itself as this article's
    // date — never free text, where the first date is as likely a widget's.
    const date = apiDate || parseDate(
      $('meta[property="article:published_time"]').attr('content') ||
      $('article time[datetime], .entry-meta time[datetime]').first().attr('datetime') ||
      $('.entry-date, .post-date').first().text() || ''
    )

    let summary = ''
    $('article p, .entry-content p, .post-content p, .elementor-widget-text-editor p').each((_, el) => {
      if (summary) return
      const cleaned = ($(el).html() || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      if (cleaned.length > 40) summary = cleaned.slice(0, 300)
    })

    const category = $('[rel="tag"], .category-link, .post-categories a').first().text().trim()
    return { date, summary, category }
  } catch {
    return { date: apiDate, summary: '', category: '' }
  }
}

async function scrapeDiocese(): Promise<FeedItem[]> {
  console.log(`📡 Fetching Anglican Diocese: ${DIOCESE_URL}/news ...`)
  try {
    const res = await fetch(`${DIOCESE_URL}/news`, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) {
      console.warn(`  ⚠️ HTTP ${res.status}`)
      health.push({ name: DIOCESE_SOURCE, ok: false, items: 0, note: `HTTP ${res.status}` })
      return []
    }
    const html = await res.text()
    const $ = cheerio.load(html)

    const urlSet = new Set<string>()
    const links: { title: string; url: string }[] = []

    $('a').each((_, el) => {
      const href = $(el).attr('href') || ''
      const text = $(el).text().trim()
      if (!href.includes('anglicandioceseja.org') || !text || text.length < 15 || urlSet.has(href)) return
      try { if (!isArticleUrl(href)) return } catch { return }
      urlSet.add(href)
      links.push({ title: text, url: href })
    })

    console.log(`  Found ${links.length} article links, fetching details...`)
    const results: FeedItem[] = []
    let undated = 0

    for (let i = 0; i < links.length; i += 5) {
      const batch = links.slice(i, i + 5)
      const details = await Promise.all(batch.map(l => fetchArticleDetails(l.url)))
      batch.forEach((link, j) => {
        // Without a date an item can't be placed as news or event, or retired.
        if (!details[j].date) { undated++; return }
        results.push({
          id: slugify(link.title),
          date: details[j].date,
          title: link.title,
          summary: details[j].summary,
          report: '',
          category: details[j].category || 'diocese',
          parish: null,
          source: DIOCESE_SOURCE,
          url: link.url,
        })
      })
    }

    console.log(`  ✅ ${results.length} items from Diocese${undated ? ` (${undated} undated, skipped)` : ''}`)
    health.push({
      name: DIOCESE_SOURCE, ok: true, items: results.length,
      ...(undated ? { note: `${undated} undated article(s) skipped` } : {}),
    })
    return results
  } catch (err) {
    console.warn(`  ⚠️ Diocese scrape failed: ${err}`)
    health.push({ name: DIOCESE_SOURCE, ok: false, items: 0, note: String(err).slice(0, 120) })
    return []
  }
}

// ── Source 2: Jamaica Gleaner — Anglican/church news ─────────────────────────

// The Gleaner's on-site search (?s=) is no longer scrapeable: the server ignores the
// query and serves the homepage, and the real search is a client-side Google Custom
// Search widget that a plain fetch can't execute — which is why the old selectors
// always returned 0. Instead we discover Gleaner coverage through Google News RSS
// (which indexes the Gleaner) and keep only Gleaner-published items. The RSS link is
// a Google redirect, but it resolves to the article and is clickable, satisfying the
// feed's "every item must be reachable" rule.
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

async function scrapeGleaner(): Promise<FeedItem[]> {
  const RSS_URL =
    'https://news.google.com/rss/search?q=' +
    encodeURIComponent('anglican jamaica') +
    '&hl=en-JM&gl=JM&ceid=JM:en'
  console.log(`📡 Fetching Gleaner (via Google News): ${RSS_URL} ...`)
  try {
    const res = await fetch(RSS_URL, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) {
      console.warn(`  ⚠️ HTTP ${res.status}`)
      health.push({ name: GLEANER_SOURCE, ok: false, items: 0, note: `HTTP ${res.status}` })
      return []
    }
    const xml = await res.text()
    const $ = cheerio.load(xml, { xmlMode: true })

    const results: FeedItem[] = []
    const seen = new Set<string>()

    $('item').each((_, el) => {
      const $el = $(el)
      const source = $el.find('source').text().trim()
      // Keep only Gleaner-published items so the feed's source label stays honest.
      if (!/gleaner/i.test(source)) return

      // Google News titles are "Headline - Source"; strip the trailing source.
      const rawTitle = $el.find('title').text().trim()
      const title = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim()
      const url = $el.find('link').text().trim()
      if (!title || title.length < 12 || !url || seen.has(url)) return

      const date = parseDate($el.find('pubDate').text())
      if (!date) return
      seen.add(url)

      results.push({
        id: slugify(title),
        date,
        title,
        summary: '',
        report: '',
        // Press coverage, not a parish notice — it used to be badged 'parish'
        // whether or not it concerned a parish.
        category: 'press',
        parish: null,
        source: GLEANER_SOURCE,
        url,
      })
    })

    console.log(`  ✅ ${results.length} items from Gleaner`)
    health.push({ name: GLEANER_SOURCE, ok: true, items: results.length })
    return results
  } catch (err) {
    console.warn(`  ⚠️ Gleaner scrape failed: ${err}`)
    health.push({ name: GLEANER_SOURCE, ok: false, items: 0, note: String(err).slice(0, 120) })
    return []
  }
}

// ── Carry-over: scraped items already on the live site ───────────────────────

async function fetchDeployedScraped(): Promise<FeedItem[]> {
  console.log(`📡 Fetching deployed feed: ${DEPLOYED_FEED_URL} ...`)
  try {
    const res = await fetch(DEPLOYED_FEED_URL, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) {
      console.warn(`  ⚠️ HTTP ${res.status} — nothing carried over`)
      return []
    }
    const items: unknown = await res.json()
    const scraped = Array.isArray(items) ? (items as FeedItem[]).filter(isScraped) : []
    console.log(`  ✅ ${scraped.length} scraped items carried over`)
    return scraped
  } catch (err) {
    console.warn(`  ⚠️ Deployed feed unavailable (${err}) — nothing carried over`)
    return []
  }
}

// ── Main: merge, dedupe, retire, write ──────────────────────────────────────

async function main() {
  // The repo's feed: hand-written items, reports, local edits.
  let existing: FeedItem[] = []
  if (existsSync(FEED_FILE)) {
    try { existing = JSON.parse(readFileSync(FEED_FILE, 'utf-8')) } catch {}
  }

  const [deployed, diocese, gleaner] = await Promise.all([
    fetchDeployedScraped(),
    scrapeDiocese(),
    scrapeGleaner(),
  ])

  const scraped = [...diocese, ...gleaner]
  console.log(`\n📊 Total scraped: ${scraped.length} items`)

  // Merge, in order of precedence: the repo's items (hand edits and reports
  // win), then scraped items carried over from the deployed feed, then this
  // run's scrape. Items are matched on URL. The title-derived id is only a key:
  // a new article repeating an old title — next year's "Easter Message from the
  // Bishop" — gets a distinct id instead of being discarded as a duplicate.
  const all: FeedItem[] = []
  const byUrl = new Map<string, FeedItem>()
  const ids = new Set<string>()

  const add = (item: FeedItem) => {
    if (item.url && byUrl.has(item.url)) return
    let id = item.id
    for (let n = 1; ids.has(id); n++) id = `${item.id}-${item.date || 'undated'}${n > 1 ? `-${n}` : ''}`
    const entry = id === item.id ? item : { ...item, id }
    all.push(entry)
    ids.add(id)
    if (entry.url) byUrl.set(entry.url, entry)
  }

  existing.forEach(add)
  deployed.forEach(add)

  for (const item of scraped) {
    const known = item.url ? byUrl.get(item.url) : undefined
    if (known) {
      // The source is authoritative on when an article was published — this is
      // how a wrongly dated item gets corrected. Every other field keeps its
      // (possibly hand-edited) value.
      if (item.date && known.date !== item.date) known.date = item.date
      continue
    }
    add(item)
  }

  // Older runs filed every Gleaner story as a 'parish' notice.
  for (const item of all) {
    if (item.source === GLEANER_SOURCE && item.category === 'parish') item.category = 'press'
  }

  // Retire: remove items outside the 6-month window
  const kept = all.filter(item => isWithinWindow(item.date))

  // Sort: future events (nearest first), then past news (newest first)
  const now = jamaicaDate(new Date())
  kept.sort((a, b) => {
    const aFuture = a.date > now
    const bFuture = b.date > now
    if (aFuture && !bFuture) return -1
    if (!aFuture && bFuture) return 1
    if (aFuture && bFuture) return a.date.localeCompare(b.date)   // nearest first
    return b.date.localeCompare(a.date)                            // newest first
  })

  writeFileSync(FEED_FILE, JSON.stringify(kept, null, 2))
  console.log(`✅ Wrote ${kept.length} feed items → ${FEED_FILE}`)

  const events = kept.filter(i => i.date > now)
  const news = kept.filter(i => i.date <= now)
  console.log(`   📅 ${events.length} upcoming events, 📰 ${news.length} recent news`)

  // Freshness metadata. Without this the feed just ages silently: the page
  // looked identical whether it had been refreshed today or three months ago.
  const meta = {
    checkedAt: new Date().toISOString(),
    latestItem: kept.map(i => i.date).filter(Boolean).sort().slice(-1)[0] ?? null,
    events: events.length,
    news: news.length,
    sources: health,
  }
  writeFileSync(META_FILE, JSON.stringify(meta, null, 2))
  console.log(`✅ Wrote feed metadata → ${META_FILE}`)

  const broken = health.filter(h => !h.ok)
  if (broken.length) {
    console.warn(`⚠️  ${broken.length} source(s) failed: ${broken.map(b => `${b.name} (${b.note})`).join(', ')}`)
  }
}

main().catch(err => { console.error(err); process.exit(1) })
