import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { marked } from 'marked'
import L from 'leaflet'
import { useRoute, to } from '../lib/router'
import { setSeo, resetSeo } from '../lib/seo'
import { buildSrcSet, responsiveSrc } from '../lib/cloudinary'
import { PARISHES } from '../lib/parishes'
import { linkifyArticle } from '../lib/linkify'
import { isMarkdown } from '../lib/content'
import { leadFromMarkdown, type ChurchGeo, type CureInfo, type NearbyChurch } from '../lib/church'
import { loadChurchData } from '../lib/churchData'
import { prerenderedData } from '../lib/prerendered'
import ChurchArticle from '../components/ChurchArticle'
import type { MediaRow } from '../lib/schemas'

const renderNarrative = (md: string) => marked.parse(md) as string
const imagesOf = (rows: MediaRow[]) => rows.filter(m => m.type === 'image')

function applySeo(md: string, geo: ChurchGeo | null, images: MediaRow[]) {
  if (!md) { setSeo({ title: 'Church not found' }); return }
  if (!geo) return
  setSeo({
    title: geo.displayName,
    description: leadFromMarkdown(md) ?? `${geo.displayName} — Anglican church in ${geo.parish}, Jamaica.`,
    image: images[0] ? responsiveSrc(images[0].url, 1200, { height: 630, crop: 'fill' }) : undefined,
    type: 'article',
  })
}

export default function ChurchDetailPage() {
  const route = useRoute()
  const slug = route.replace('/church/', '')

  // The HTML this page arrived in may already carry this church (see
  // lib/prerendered): then start complete, with nothing to fetch, and React's
  // first paint swaps the static article for the live one in a single commit.
  const pre = prerenderedData()
  const embedded = pre?.kind === 'church' && pre.id === slug ? pre : null

  const [html, setHtml] = useState(() => embedded ? renderNarrative(embedded.md) : '')
  const [media, setMedia] = useState<MediaRow[]>(() => embedded ? imagesOf(embedded.media) : [])
  const [loading, setLoading] = useState(!embedded)
  const [geo, setGeo] = useState<ChurchGeo | null>(embedded?.geo ?? null)
  const [clergy, setClergy] = useState<string[]>(embedded?.clergy ?? [])
  const [nearby, setNearby] = useState<NearbyChurch[]>(embedded?.nearby ?? [])
  const [cure, setCure] = useState<CureInfo | null>(embedded?.cure ?? null)
  const [lightbox, setLightbox] = useState<MediaRow | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const mediaStripRef = useRef<HTMLDivElement | null>(null)
  const lightboxCloseRef = useRef<HTMLButtonElement | null>(null)
  const articleRef = useRef<HTMLElement | null>(null)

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

    if (embedded) {
      // Everything is on the page already; only the document head needs setting.
      applySeo(embedded.md, embedded.geo, imagesOf(embedded.media))
    } else {
      setLoading(true)
      // Two small fetches: the narrative, and the church's own data file
      // (facts, photographs, clergy, neighbours) — not the site-wide indices.
      Promise.all([
        fetch(`${import.meta.env.BASE_URL}content/churches/${slug}.md`).then(r => isMarkdown(r) ? r.text() : ''),
        loadChurchData(slug),
      ]).then(([md, data]) => {
        if (cancelled) return
        const churchGeo = data?.geo ?? null
        const images = imagesOf(data?.media ?? [])
        setHtml(md ? renderNarrative(md) : '<p>Church not found.</p>')
        setMedia(images)
        setGeo(churchGeo)
        setClergy(data?.clergy ?? [])
        setNearby(data?.nearby ?? [])
        setCure(data?.cure ?? null)
        applySeo(md, churchGeo, images)
      }).catch(() => {
        if (!cancelled) setHtml('<p>Failed to load church details.</p>')
      }).finally(() => {
        if (!cancelled) setLoading(false)
      })
    }

    return () => { cancelled = true; resetSeo() }
  }, [slug, embedded])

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
    <>
      <ChurchArticle
        id={slug}
        geo={geo}
        html={html}
        media={media}
        clergy={clergy}
        nearby={nearby}
        cure={cure}
        href={to}
        loading={loading}
        onOpenImage={setLightbox}
        articleRef={articleRef}
        mediaStripRef={mediaStripRef}
        map={
          <div
            ref={satelliteMapRef}
            className="rounded-lg border border-gray-200"
            style={{ height: 350, width: '100%' }}
          />
        }
      />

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
    </>
  )
}
