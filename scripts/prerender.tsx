/**
 * Post-build prerender for SEO and first paint.
 *
 * GitHub Pages can't run an SPA server, and hash URLs aren't crawlable. This
 * emits a real HTML file per route (directory-style index.html) cloned from
 * the built dist/index.html, with per-page <title>, description, canonical,
 * Open Graph, Twitter and JSON-LD tags injected. It also writes sitemap.xml,
 * robots.txt and a 404.html SPA fallback.
 *
 * Every page gets the site frame (header, footer) as static HTML, rendered
 * from the same React components the browser uses. Church and parish pages
 * also get their content: the narrative, photographs, key facts and links,
 * so the research is there for crawlers, archives and readers without
 * JavaScript, and the first paint is the finished page. The page's data is
 * embedded as JSON (lib/prerendered) so the React page can start complete and
 * replace the static markup with the live one in a single commit; main.tsx
 * loads the page module first so no Suspense fallback is shown in between.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { marked } from 'marked'
import { PARISHES } from '../src/lib/parishes'
import { hrefFor } from '../src/lib/href'
import { leadFromMarkdown, markLead, type ChurchData } from '../src/lib/church'
import { PAYLOAD_ID, type PagePayload } from '../src/lib/prerendered'
import Layout from '../src/components/Layout'
import HeaderView from '../src/components/HeaderView'
import FooterView from '../src/components/FooterView'
import ChurchArticle from '../src/components/ChurchArticle'
import ParishView, { sortParishChurches } from '../src/components/ParishView'
import type { ChurchRow } from '../src/lib/schemas'

const ORIGIN = 'https://kwierenga.github.io'
const BASE = '/Anglican-Churches-in-Jamaica/'           // must match vite.config base
const SITE = ORIGIN + BASE                              // ends with '/'
const DIST = path.resolve('dist')
const BUILD = path.resolve('data/build')
const CONTENT = path.resolve('content/churches')
const DEFAULT_IMAGE = 'https://res.cloudinary.com/kwierenga/image/upload/w_1200,h_630,c_fill,f_auto,q_auto/v1774647565/spanish-town-1_fdfjqi.jpg'
const SUFFIX = ' — Anglican Churches in Jamaica'
const SITE_NAME = 'Anglican Churches in Jamaica'

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('❌ dist/index.html not found — run vite build first.')
  process.exit(1)
}
const template = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')
const ROOT_TAG = '<div id="root"></div>'
if (!template.includes(ROOT_TAG)) {
  console.error(`❌ dist/index.html has no ${ROOT_TAG} to render into.`)
  process.exit(1)
}

const href = (p: string) => hrefFor(BASE, p)

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** JSON safe to inline in a <script>: no "</script>" or comment openers can form. */
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')

// Replacements below use functions, not strings: in a replacement string `$&`,
// `$1` and friends are patterns, so a description containing "$" would corrupt the page.
function setMeta(html: string, attr: 'name' | 'property', key: string, content: string): string {
  const re = new RegExp(`(<meta ${attr}="${key}"[^>]*content=")[^"]*(")`)
  if (re.test(html)) return html.replace(re, (_m, open: string, close: string) => `${open}${esc(content)}${close}`)
  return html.replace('</head>', () => `    <meta ${attr}="${key}" content="${esc(content)}" />\n  </head>`)
}

// ── Module preloads for the page chunk ───────────────────────────────
// The React page for a prerendered route is loaded before React mounts
// (main.tsx), so hint the browser to fetch it alongside the entry bundle.
interface ManifestChunk { file: string; imports?: string[] }
const manifestPath = path.join(DIST, '.vite', 'manifest.json')
const manifest: Record<string, ManifestChunk> = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : {}
if (!Object.keys(manifest).length) console.warn('⚠️  No build manifest — pages get no modulepreload hints.')

function chunkFiles(key: string, seen = new Set<string>()): string[] {
  const entry = manifest[key]
  if (!entry || seen.has(key)) return []
  seen.add(key)
  const out = [entry.file]
  for (const imp of entry.imports ?? []) out.push(...chunkFiles(imp, seen))
  // Whatever the entry already loads needs no second hint.
  return out.filter(f => !template.includes(f))
}
const PRELOAD = {
  church: chunkFiles('src/pages/ChurchDetailPage.tsx'),
  parish: chunkFiles('src/pages/ParishPage.tsx'),
}

// ── Static frame ─────────────────────────────────────────────────────
type Kind = 'shell' | 'church' | 'parish'

/** The page frame around `body`, from the same components the browser renders. */
function frame(route: string, body: ReactNode, footer: boolean): string {
  return renderToStaticMarkup(
    <Layout header={<HeaderView route={route} href={href} />} footer={footer ? <FooterView href={href} /> : null}>
      {body}
    </Layout>
  )
}

/** What a shell-only page shows until React mounts — the same as App's fallback. */
const SHELL_BODY = <div className="grid place-items-center py-24 text-gray-500 font-body">Loading…</div>

interface Page {
  route: string
  title: string
  description: string
  image?: string
  type?: string
  /** Point the canonical elsewhere — used by the retired /sources and the /map alias. */
  canonical?: string
  /** Keep out of the index and the sitemap (maintainer pages, redirect stubs). */
  noindex?: boolean
  /** Which page module main.tsx should load before mounting. */
  kind?: Kind
  /** Static content for #main. Shell pages show the loading line. */
  body?: ReactNode
  /** The directory has no footer. */
  footer?: boolean
  /** Data for the React page's first render (lib/prerendered). */
  payload?: PagePayload
  jsonLd?: object[]
  /** Sitemap <lastmod>, YYYY-MM-DD. */
  lastmod?: string
}

function render(p: Page): string {
  const title = p.title ? p.title + SUFFIX : SITE_NAME
  const url = SITE + p.route.replace(/^\//, '')
  const canonical = p.canonical ?? url
  const image = p.image || DEFAULT_IMAGE
  const kind = p.kind ?? 'shell'
  const logicalRoute = '/' + p.route.replace(/\/$/, '')

  let h = template
  h = h.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`)
  h = setMeta(h, 'name', 'description', p.description)
  h = setMeta(h, 'property', 'og:title', title)
  h = setMeta(h, 'property', 'og:description', p.description)
  h = setMeta(h, 'property', 'og:type', p.type || 'website')
  h = setMeta(h, 'property', 'og:url', canonical)
  h = setMeta(h, 'property', 'og:image', image)

  const preload = kind === 'shell' ? [] : PRELOAD[kind]
  const inject =
    `    <link rel="canonical" href="${esc(canonical)}" />\n` +
    (p.noindex ? `    <meta name="robots" content="noindex,follow" />\n` : '') +
    `    <meta name="twitter:title" content="${esc(title)}" />\n` +
    `    <meta name="twitter:description" content="${esc(p.description)}" />\n` +
    `    <meta name="twitter:image" content="${esc(image)}" />\n` +
    preload.map(f => `    <link rel="modulepreload" crossorigin href="${BASE}${f}" />\n`).join('') +
    (p.jsonLd ?? []).map(j => `    <script type="application/ld+json">${inlineJson(j)}</script>\n`).join('') +
    (p.payload ? `    <script type="application/json" id="${PAYLOAD_ID}">${inlineJson(p.payload)}</script>\n` : '') +
    `  </head>`
  h = h.replace('</head>', () => inject)

  const body = frame(logicalRoute, p.body ?? SHELL_BODY, p.footer !== false)
  h = h.replace(ROOT_TAG, () => `<div id="root" data-prerender="${kind}">${body}</div>`)
  return h
}

function write(route: string, html: string) {
  // route '' -> dist/index.html; 'churches' -> dist/churches/index.html
  const dir = route ? path.join(DIST, route) : DIST
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html)
}

const ogImage = (url: string) => url.replace('/upload/', '/upload/w_1200,h_630,c_fill,f_auto,q_auto/')
const ldImage = (url: string) => url.replace('/upload/', '/upload/w_1200,q_auto,f_auto/')

// ── Structured data ──────────────────────────────────────────────────
function breadcrumbs(items: [string, string][]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
  }
}

const WEBSITE_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: SITE,
  description: 'Maps, histories and photographs of the Anglican churches of Jamaica.',
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${SITE}churches/?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
}

// ── Last-modified dates, from git, in one pass ───────────────────────
// Newest commit first, so the first date seen for a path is its last change.
// Needs full history: the deploy workflow checks out with fetch-depth 0.
function lastModified(dir: string): Map<string, string> {
  const map = new Map<string, string>()
  try {
    const out = execFileSync('git', ['log', '--format=%x01%cI', '--name-only', '--', dir], {
      encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    })
    let date = ''
    for (const raw of out.split('\n')) {
      const line = raw.trim()
      if (line.startsWith('\x01')) { date = line.slice(1, 11); continue }
      if (line && date && !map.has(line)) map.set(line, date)
    }
  } catch {
    console.warn('⚠️  git log unavailable — sitemap written without <lastmod>.')
  }
  return map
}
const narrativeDates = lastModified('content/churches')
if (narrativeDates.size && new Set(narrativeDates.values()).size === 1) {
  console.warn('⚠️  Every narrative shows the same last-modified date — is this a shallow clone? (fetch-depth: 0)')
}

// ── Static pages ────────────────────────────────────────────────────
// Keep titles and descriptions in step with STATIC_META in src/App.tsx.
const DIRECTORY_DESC = 'Browse, search and filter all Anglican churches in Jamaica on an interactive map.'
const ABOUT_DESC = 'About this project, and the principal UK and Jamaican sources drawn on in the church narratives.'

const STATIC: Page[] = [
  { route: '', title: '', description: 'Explore Anglican churches across Jamaica — maps, histories, photos, and heritage information for cathedrals, churches, chapels, and ruins.', jsonLd: [WEBSITE_LD] },
  { route: 'churches/', title: 'Church Directory', description: DIRECTORY_DESC, footer: false },
  // /map is an alias of the directory the app still routes. Without its own
  // file a hard refresh fell through to GitHub's 404 status.
  { route: 'map/', title: 'Church Directory', noindex: true, canonical: SITE + 'churches/', description: DIRECTORY_DESC, footer: false },
  { route: 'parishes/', title: 'Parishes', description: 'The fourteen civil parishes of Jamaica and their Anglican churches.' },
  { route: 'architecture/', title: 'Architecture', description: 'Browse Jamaican Anglican churches by architectural style — Georgian, Gothic Revival, vernacular Caribbean, estate chapels, and post-war modernist.' },
  { route: 'clergy/', title: 'Clergy Index', description: 'Index of clergy — bishops, archbishops, rectors, and priests — named in the church narratives.' },
  { route: 'history/', title: 'History', description: 'The history of the Anglican Church in Jamaica from 1655 to the present.' },
  { route: 'about/', title: 'About & Sources', description: ABOUT_DESC },
  { route: 'news/', title: 'News & Events', description: 'Recent news and upcoming events from the Anglican Diocese of Jamaica and the Cayman Islands.' },
  { route: 'glossary/', title: 'Glossary', description: 'Terms and vocabulary used across the site.' },
  // Retired: the bibliography lives on /about. The file stays so inbound links
  // and the old sitemap entry resolve; the app redirects and the canonical points to /about.
  { route: 'sources/', title: 'About & Sources', noindex: true, canonical: SITE + 'about/', description: ABOUT_DESC },
  // Maintainer punch-list — reachable by URL, not linked and not indexed.
  {
    route: 'data/', title: 'Data Coverage', noindex: true,
    description: 'Maintainer punch-list of what each church entry still needs — photographs, photo credits, architectural style and structured facts.',
  },
]

interface SitemapEntry { loc: string; lastmod?: string }
const allUrls: SitemapEntry[] = []
for (const p of STATIC) {
  write(p.route, render(p))
  if (!p.noindex) allUrls.push({ loc: SITE + p.route })
}

// ── Data shared by parish and church pages ──────────────────────────
const churches: ChurchRow[] = JSON.parse(fs.readFileSync(path.join(BUILD, 'search-index.json'), 'utf8'))

/** The church's own data file, exactly what the live page fetches. */
function churchData(id: string): ChurchData | null {
  const p = path.join(BUILD, 'church', `${id}.json`)
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null
}

// ── Parish pages ────────────────────────────────────────────────────
const CLOUD = 'https://res.cloudinary.com/kwierenga/image/upload'
const PARISH_CONTENT = path.resolve('content/parishes')
for (const parish of PARISHES) {
  const route = `parish/${parish.slug}/`
  const rows = sortParishChurches(churches.filter(c => c.parish === parish.name))
  const storyPath = path.join(PARISH_CONTENT, `${parish.slug}.md`)
  const history = fs.existsSync(storyPath) ? fs.readFileSync(storyPath, 'utf8') : ''
  write(route, render({
    route, title: `${parish.name} parish`, description: parish.blurb, type: 'article',
    image: ogImage(`${CLOUD}/${parish.heroImage}.jpg`),
    kind: 'parish',
    body: <ParishView info={parish} churches={rows} href={href} historyHtml={history ? (marked.parse(history) as string) : ''} />,
    payload: { kind: 'parish', slug: parish.slug, churches: rows, history },
    jsonLd: [breadcrumbs([[SITE_NAME, SITE], ['Parishes', SITE + 'parishes/'], [parish.name, SITE + route]])],
  }))
  allUrls.push({ loc: SITE + route })
}

// ── Church pages ────────────────────────────────────────────────────
const parishSlug = new Map(PARISHES.map(p => [p.name, p.slug]))

for (const c of churches) {
  const route = `church/${c.id}/`
  const url = SITE + route
  const mdPath = path.join(CONTENT, `${c.id}.md`)
  const md = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : ''
  // displayName, not name: a dozen churches are called "St. Matthew's", and
  // duplicate <title>s are both useless to a reader and bad for search.
  const label = c.displayName || c.name
  const description = leadFromMarkdown(md) ?? `${label} — Anglican ${c.classification.replace('_', ' ')} in ${c.parish}, Jamaica.`
  const data = churchData(c.id)
  const geo = data?.geo ?? null
  const images = (data?.media ?? []).filter(m => m.type === 'image')
  const clergy = data?.clergy ?? []
  const nearby = data?.nearby ?? []
  const cure = data?.cure ?? null
  const html = md ? markLead(marked.parse(md) as string) : '<p>Church not found.</p>'
  const isRuin = c.classification === 'ruin' || c.status === 'ruin'

  const place = geo && {
    '@context': 'https://schema.org',
    // A ruin is a landmark, not a place of worship.
    '@type': isRuin ? 'LandmarksOrHistoricalBuildings' : 'Church',
    name: label,
    url,
    description,
    ...(images.length ? { image: images.slice(0, 4).map(m => ldImage(m.url)) } : {}),
    geo: { '@type': 'GeoCoordinates', latitude: geo.lat, longitude: geo.lng },
    address: {
      '@type': 'PostalAddress',
      ...(c.town ? { addressLocality: c.town } : {}),
      addressRegion: c.parish,
      addressCountry: 'JM',
    },
    ...(geo.founded ? { foundingDate: String(geo.founded) } : {}),
  }
  const slug = parishSlug.get(c.parish)
  const crumbs: [string, string][] = [[SITE_NAME, SITE], ['Churches', SITE + 'churches/']]
  if (slug) crumbs.push([c.parish, `${SITE}parish/${slug}/`])
  crumbs.push([label, url])

  const lastmod = narrativeDates.get(`content/churches/${c.id}.md`)
  write(route, render({
    route, title: label, description, type: 'article',
    image: images[0] ? ogImage(images[0].url) : undefined,
    kind: 'church',
    body: <ChurchArticle id={c.id} geo={geo} html={html} media={images} clergy={clergy} nearby={nearby} cure={cure} href={href} />,
    payload: { kind: 'church', id: c.id, geo, media: data?.media ?? [], clergy, nearby, cure, md },
    jsonLd: [...(place ? [place] : []), breadcrumbs(crumbs)],
    lastmod,
  }))
  allUrls.push({ loc: url, lastmod })
}

// ── 404 SPA fallback ────────────────────────────────────────────────
fs.writeFileSync(path.join(DIST, '404.html'), render({ ...STATIC[0], jsonLd: undefined }))

// ── sitemap.xml + robots.txt ────────────────────────────────────────
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  allUrls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n') +
  `\n</urlset>\n`
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), sitemap)
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`)

// The manifest served its purpose; don't ship it.
fs.rmSync(path.join(DIST, '.vite'), { recursive: true, force: true })

const dated = allUrls.filter(u => u.lastmod).length
console.log(`✅ Prerendered ${allUrls.length} pages (${dated} with lastmod) + sitemap.xml, robots.txt, 404.html`)
