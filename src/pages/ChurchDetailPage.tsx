import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import L from 'leaflet'
import { useRoute, to } from '../lib/router'
import { setSeo, resetSeo } from '../lib/seo'
import { buildSrcSet, responsiveSrc } from '../lib/cloudinary'
import { slugifyParish, PARISHES } from '../lib/parishes'
import { contributeMailto } from '../lib/site'
import { linkifyArticle } from '../lib/linkify'
import { isMarkdown } from '../lib/content'
import Button from '../components/Button'
import Badge, { CONDITION_LABEL } from '../components/Badge'
import type { MediaRow } from '../lib/schemas'

type MediaIndex = Record<string, MediaRow[]>
let _mediaIndex: MediaIndex | null = null
async function getMediaIndex(): Promise<MediaIndex> {
  if (_mediaIndex) return _mediaIndex
  const res = await fetch(`${import.meta.env.BASE_URL}data/build/media-index.json`)
  // Cache only a successful load. Caching a failure as {} left every church
  // saying "No photograph yet" for the rest of the session.
  if (!res.ok) return {}
  _mediaIndex = await res.json()
  return _mediaIndex!
}

const STYLE_META: Record<string, { title: string; icon: string }> = {
  georgian: { title: 'Georgian Colonial', icon: '\u{1F3DB}' },
  gothic_revival: { title: 'Gothic Revival', icon: '\u{26EA}' },
  vernacular: { title: 'Vernacular Caribbean', icon: '\u{1F334}' },
  estate_chapel: { title: 'Estate Chapel', icon: '\u{1F3E1}' },
  modernist: { title: 'Post-War Modernist', icon: '\u{1F3D7}' },
}

// Clergy named in this church's narrative (reverse of clergy-index).
let _clergyIndex: Record<string, { id: string }[]> | null = null
async function getClergyForChurch(id: string): Promise<string[]> {
  if (!_clergyIndex) {
    const res = await fetch(`${import.meta.env.BASE_URL}data/build/clergy-index.json`)
    if (!res.ok) return []
    _clergyIndex = await res.json()
  }
  return Object.entries(_clergyIndex!)
    .filter(([, mentions]) => mentions.some(m => m.id === id))
    .map(([name]) => name)
}

interface ChurchGeo {
  lat: number
  lng: number
  name: string
  /** `name` disambiguated by town where the dedication is shared (see build-data). */
  displayName: string
  parish: string
  town?: string
  classification?: string
  status?: string
  styles?: string[]
  founded?: number
  built?: number
  consecrated?: number
  dates_source?: string
  building_condition?: 'damaged' | 'destroyed'
  patron_saint?: string
  heritage?: string
}

let _geoCache: Record<string, ChurchGeo> | null = null
async function getChurchGeo(id: string): Promise<ChurchGeo | null> {
  if (!_geoCache) {
    const res = await fetch(`${import.meta.env.BASE_URL}data/build/churches.geo.json`)
    if (!res.ok) return null
    const fc = await res.json()
    _geoCache = {}
    for (const f of fc.features) {
      const p = f.properties
      _geoCache[p.id] = {
        lat: f.geometry.coordinates[1],
        lng: f.geometry.coordinates[0],
        name: p.name,
        displayName: p.displayName ?? p.name,
        parish: p.parish,
        town: p.town,
        classification: p.classification,
        status: p.status,
        styles: p.styles ?? [],
        founded: p.founded,
        built: p.built,
        consecrated: p.consecrated,
        dates_source: p.dates_source,
        building_condition: p.building_condition,
        patron_saint: p.patron_saint,
        heritage: p.heritage,
      }
    }
  }
  return _geoCache[id] ?? null
}

export default function ChurchDetailPage() {
  const route = useRoute()
  const slug = route.replace('/church/', '')
  const [html, setHtml] = useState('')
  const [media, setMedia] = useState<MediaRow[]>([])
  const [loading, setLoading] = useState(true)
  const [geo, setGeo] = useState<ChurchGeo | null>(null)
  const [clergy, setClergy] = useState<string[]>([])
  const [lightbox, setLightbox] = useState<MediaRow | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const mediaStripRef = useRef<HTMLDivElement | null>(null)
  const lightboxCloseRef = useRef<HTMLButtonElement | null>(null)
  const articleRef = useRef<HTMLElement | null>(null)

  // Stable across re-renders. React 19 compares this prop by object identity and
  // rewrites innerHTML whenever it changes — an inline {__html} on every render
  // meant opening the photo lightbox wiped the linkified narrative.
  const articleHtml = useMemo(() => ({ __html: html }), [html])

  const satelliteMapRef = useCallback((el: HTMLDivElement | null) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove()
      mapInstanceRef.current = null
    }
    if (!el || !geo) return
    const map = L.map(el, { zoomControl: true }).setView([geo.lat, geo.lng], 17)
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics' }
    )
    const terrain = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 18, attribution: 'Tiles &copy; Esri' }
    )
    satellite.addTo(map)
    L.control.layers(
      { 'Satellite': satellite, 'Terrain': terrain },
      {},
      { position: 'topright', collapsed: false }
    ).addTo(map)
    L.circleMarker([geo.lat, geo.lng], {
      radius: 8, color: '#fff', weight: 2, fillColor: '#8B0000', fillOpacity: 1,
    }).addTo(map)
    requestAnimationFrame(() => map.invalidateSize())
    mapInstanceRef.current = map
  }, [geo])

  useEffect(() => {
    if (!lightbox) return
    const prev = document.activeElement as HTMLElement | null
    lightboxCloseRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [lightbox])

  // Synchronously reset scroll BEFORE the browser paints the new church.
  useLayoutEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    const resetScroll = () => {
      window.scrollTo(0, 0)
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
      if (mediaStripRef.current) mediaStripRef.current.scrollLeft = 0
    }
    resetScroll()
    const r1 = requestAnimationFrame(resetScroll)
    const r2 = requestAnimationFrame(() => requestAnimationFrame(resetScroll))
    const t = setTimeout(resetScroll, 300)
    return () => {
      cancelAnimationFrame(r1)
      cancelAnimationFrame(r2)
      clearTimeout(t)
    }
  }, [slug, loading])

  useEffect(() => {
    if (!slug) return
    // Set once the reader has moved on, so a slow response can't write this
    // church's content or <title> over the page that replaced it.
    let cancelled = false
    setLoading(true)
    Promise.all([
      fetch(`${import.meta.env.BASE_URL}content/churches/${slug}.md`).then(r => isMarkdown(r) ? r.text() : ''),
      getMediaIndex(),
      getChurchGeo(slug),
    ]).then(([md, idx, churchGeo]) => {
      if (cancelled) return
      setHtml(md ? (marked.parse(md) as string) : '<p>Church not found.</p>')
      const images = idx[slug]?.filter(m => m.type === 'image') ?? []
      setMedia(images)
      setGeo(churchGeo)

      if (!md) {
        setSeo({ title: 'Church not found' })
      } else if (churchGeo) {
        const firstPara = md.split(/\n\s*\n/).find(p => !p.startsWith('#') && !p.startsWith('**') && p.trim().length > 40)
        const description = firstPara
          ? firstPara.replace(/[*_`[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200)
          : `${churchGeo.displayName} — Anglican church in ${churchGeo.parish}, Jamaica.`
        const heroImage = images[0]
          ? responsiveSrc(images[0].url, 1200, { height: 630, crop: 'fill' })
          : undefined
        setSeo({
          title: churchGeo.displayName,
          description,
          image: heroImage,
          type: 'article',
        })
      }
    }).catch(() => {
      if (!cancelled) setHtml('<p>Failed to load church details.</p>')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })

    getClergyForChurch(slug)
      .then(names => { if (!cancelled) setClergy(names) })
      .catch(() => { if (!cancelled) setClergy([]) })

    return () => { cancelled = true; resetSeo() }
  }, [slug])

  const styles = geo?.styles ?? []

  // Show the panel only when it carries something the narrative doesn't already
  // say. Photograph count alone isn't a reason to open a "Key Facts" box.
  const hasKeyFacts = Boolean(
    geo && (geo.founded || geo.built || geo.consecrated || geo.building_condition ||
            geo.patron_saint || geo.heritage || styles.length > 0)
  )

  // Mark the intro/lead paragraph crimson, then auto-link parishes + clergy.
  // This effect owns those DOM changes, so each run starts from the pristine
  // narrative: clergy names arrive after the first pass, and re-decorating an
  // already-linked article would link every term's second occurrence too.
  // `loading` is a dependency because the article only mounts once it's false.
  useEffect(() => {
    const root = articleRef.current
    if (!root || !html) return
    root.innerHTML = html

    // The first top-level paragraph that isn't the bold "Parish · Class · status"
    // meta line is the church's introduction — render it as a crimson lead.
    const lead = Array.from(root.children).find(
      (el): el is HTMLElement =>
        el.tagName === 'P' &&
        !(el.firstElementChild?.tagName === 'STRONG' && (el.textContent ?? '').includes('·'))
    )
    lead?.classList.add('church-lead')

    const terms = [
      ...PARISHES.map(p => ({ text: p.name, href: to(`/parish/${p.slug}`) })),
      ...clergy.map(name => ({ text: name, href: `${to('/clergy')}?q=${encodeURIComponent(name)}` })),
    ].sort((a, b) => b.text.length - a.text.length)
    linkifyArticle(root, terms)
  }, [html, clergy, loading])

  return (
    <main className="max-w-4xl mx-auto px-4 py-10">
      <nav aria-label="Breadcrumb" className="font-body text-sm text-gray-500 mb-6 flex flex-wrap items-center gap-1.5">
        <a href={to('/')} className="text-crimson hover:text-crimson-dark">Home</a>
        <span className="text-gray-300">/</span>
        <a href={to('/churches')} className="text-crimson hover:text-crimson-dark">Churches</a>
        {geo && (
          <>
            <span className="text-gray-300">/</span>
            <a href={to(`/parish/${slugifyParish(geo.parish)}`)} className="text-crimson hover:text-crimson-dark">
              {geo.parish}
            </a>
            <span className="text-gray-300">/</span>
            <span className="text-gray-700">{geo.displayName}</span>
          </>
        )}
      </nav>

      {loading ? (
        <p className="text-gray-500 font-body">Loading...</p>
      ) : (
        <>
          {/* Photos — strip, or placeholder + contribute prompt (#1) */}
          {media.length > 0 ? (
            <div ref={mediaStripRef} className="flex gap-3 overflow-x-auto pb-3 mb-6">
              {media.map((m, i) => (
                <figure key={i} className="shrink-0 m-0">
                  <img
                    src={responsiveSrc(m.url, 400, { height: 300, crop: 'fill' })}
                    srcSet={buildSrcSet(m.url, { widths: [400, 600, 800, 1200], height: 300, crop: 'fill' })}
                    sizes="(max-width: 640px) 50vw, 400px"
                    alt={m.caption}
                    loading={i === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    width={400}
                    height={300}
                    className="h-48 w-auto rounded-lg object-cover cursor-zoom-in"
                    onClick={() => setLightbox(m)}
                  />
                  <figcaption className="text-xs text-gray-500 mt-1 max-w-[14rem]">
                    {m.caption}
                    {/* Roughly half the collection has no recorded credit. Saying
                        so — and asking — beats a caption that quietly implies we
                        know the provenance. */}
                    {m.credit
                      ? ` — ${m.credit}`
                      : (
                        <>
                          {m.caption ? ' — ' : ''}
                          <a href={contributeMailto(geo?.displayName ?? 'this church', 'photo')}
                             className="italic text-gray-500 underline underline-offset-2 decoration-dotted hover:text-crimson">
                            credit not recorded
                          </a>
                        </>
                      )}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : geo && (
            <div className="mb-6 rounded-lg border border-dashed border-gold/50 bg-ivory px-6 py-8 text-center">
              <div className="text-gold/70 text-4xl mb-2" aria-hidden="true">&#10013;</div>
              <p className="font-heading text-gray-700">No photograph yet</p>
              <p className="font-body text-sm text-gray-500 mt-1 mb-4">
                Have a photo of {geo.displayName}? Help complete this entry.
              </p>
              <Button href={contributeMailto(geo.displayName, 'photo')} variant="outlineGold" size="sm">
                &#128247; Contribute a photo
              </Button>
            </div>
          )}

          {/* Key Facts — only what isn't already on the page.
              Parish is in the breadcrumb, town is in the heading, and
              classification + status are in the narrative's own meta line, so
              printing all four here was the same four facts a third time. The
              panel now carries only structured detail the prose doesn't state,
              and disappears entirely when there is none to show. */}
          {geo && hasKeyFacts && (
            <div className="mb-8 rounded-lg border border-gold/30 bg-parchment p-5">
              <h2 className="font-heading text-lg font-semibold text-crimson mb-3">Key Facts</h2>
              <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm font-body">
                <Fact k="Founded" v={geo.founded ? String(geo.founded) : undefined} />
                <Fact k="Present building" v={geo.built ? String(geo.built) : undefined} />
                <Fact k="Consecrated" v={geo.consecrated ? String(geo.consecrated) : undefined} />
                {geo.building_condition && (
                  <div>
                    <dt className="text-gray-500">Building</dt>
                    <dd className="mt-0.5">
                      <Badge tone={geo.building_condition}>{CONDITION_LABEL[geo.building_condition]}</Badge>
                    </dd>
                  </div>
                )}
                <Fact k="Patron saint" v={geo.patron_saint} />
                {styles.length > 0 && (
                  <div>
                    <dt className="text-gray-500">Architecture</dt>
                    <dd className="text-gray-900 font-medium flex flex-wrap gap-x-2">
                      {styles.map((key, i) => (
                        <span key={key}>
                          <a href={`${to('/architecture')}?style=${key}`} className="text-crimson hover:text-crimson-dark underline underline-offset-2">
                            {STYLE_META[key]?.title ?? key}
                          </a>{i < styles.length - 1 ? ',' : ''}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                <Fact k="Heritage" v={geo.heritage} />
                {media.length > 0 && <Fact k="Photographs" v={String(media.length)} />}
              </dl>
              {geo.dates_source && (geo.founded || geo.built || geo.consecrated) && (
                <p className="mt-3 text-xs text-gray-500 font-body">Dates: {geo.dates_source}</p>
              )}
            </div>
          )}

          <article
            ref={articleRef}
            className="prose md:prose-lg max-w-none
                       prose-headings:font-heading prose-headings:text-crimson
                       prose-p:font-body prose-p:text-gray-700
                       prose-a:text-crimson prose-a:underline prose-a:underline-offset-2"
            dangerouslySetInnerHTML={articleHtml}
          />

          {geo && (
            <div className="mt-8">
              <h3 className="font-heading text-xl font-semibold text-crimson mb-3">Location</h3>
              <div
                ref={satelliteMapRef}
                className="rounded-lg border border-gray-200"
                style={{ height: 350, width: '100%' }}
              />
              <p className="text-xs text-gray-500 mt-2 font-body">
                {geo.parish} &middot; {geo.lat.toFixed(4)}, {geo.lng.toFixed(4)}
              </p>
            </div>
          )}

          {/* Connections (#10) */}
          {geo && (
            <div className="mt-10 pt-6 border-t border-gray-200">
              <h3 className="font-heading text-xl font-semibold text-crimson mb-4">Connections</h3>
              <div className="space-y-4 font-body text-sm">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Parish</span>
                  <a href={to(`/parish/${slugifyParish(geo.parish)}`)}
                     className="px-3 py-1 rounded-full bg-crimson/10 text-crimson hover:bg-crimson hover:text-white transition-colors">
                    {geo.parish} &rarr;
                  </a>
                </div>
                {clergy.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Clergy</span>
                    {clergy.map(name => (
                      <a key={name} href={`${to('/clergy')}?q=${encodeURIComponent(name)}`}
                         className="px-3 py-1 rounded-full border border-gray-200 text-gray-700 hover:border-crimson hover:text-crimson transition-colors">
                        {name}
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-gray-500 font-body mt-5">
                Spotted an error or have more to add?{' '}
                <a href={contributeMailto(geo.displayName, 'history')} className="text-crimson underline underline-offset-2 hover:text-crimson-dark">
                  Suggest an edit &rarr;
                </a>
              </p>
            </div>
          )}
        </>
      )}

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photograph — ${geo?.displayName ?? 'church'}`}
          className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setLightbox(null)}
        >
          <button
            ref={lightboxCloseRef}
            onClick={() => setLightbox(null)}
            aria-label="Close image"
            className="absolute top-3 right-4 text-white/90 hover:text-white text-4xl leading-none"
          >
            &times;
          </button>
          <figure className="max-w-full max-h-full flex flex-col items-center">
            <img
              src={responsiveSrc(lightbox.url, 2000)}
              srcSet={buildSrcSet(lightbox.url, { widths: [1200, 1600, 2000, 2600] })}
              sizes="100vw"
              alt={lightbox.caption}
              decoding="async"
              className="max-w-full max-h-[90vh] object-contain rounded"
            />
            <figcaption className="text-sm text-gray-200 mt-3 text-center font-body">
              {lightbox.caption}
              {lightbox.credit
                ? ` — ${lightbox.credit}`
                : <span className="italic text-gray-300">{lightbox.caption ? ' — ' : ''}credit not recorded</span>}
            </figcaption>
          </figure>
        </div>
      )}
    </main>
  )
}

function Fact({ k, v }: { k: string; v?: string }) {
  if (!v) return null
  return (
    <div>
      <dt className="text-gray-500">{k}</dt>
      <dd className="text-gray-900 font-medium">{v}</dd>
    </div>
  )
}
