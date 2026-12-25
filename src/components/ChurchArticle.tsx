import { useMemo, type ReactNode, type Ref } from 'react'
import { buildSrcSet, responsiveSrc } from '../lib/cloudinary'
import { slugifyParish } from '../lib/parishes'
import { contributeMailto } from '../lib/site'
import Button from './Button'
import Badge, { CONDITION_LABEL } from './Badge'
import { splitIntro, type ChurchGeo, type CureInfo, type NearbyChurch } from '../lib/church'
import type { MediaRow } from '../lib/schemas'

const formatKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`)
/** A church's name with its town, for lists of other churches: the town always helps there, even where the dedication is unique. */
const withTown = (name: string, town: string) => (town && !name.includes(town) ? `${name}, ${town}` : name)
const CHIP = 'px-3 py-1 rounded-full border border-gray-200 text-gray-700 hover:border-crimson hover:text-crimson transition-colors'
const CHIP_PRIMARY = 'px-3 py-1 rounded-full bg-crimson/10 text-crimson hover:bg-crimson hover:text-white transition-colors'

const STYLE_META: Record<string, { title: string; icon: string }> = {
  georgian: { title: 'Georgian Colonial', icon: '\u{1F3DB}' },
  gothic_revival: { title: 'Gothic Revival', icon: '\u{26EA}' },
  vernacular: { title: 'Vernacular Caribbean', icon: '\u{1F334}' },
  estate_chapel: { title: 'Estate Chapel', icon: '\u{1F3E1}' },
  modernist: { title: 'Post-War Modernist', icon: '\u{1F3D7}' },
}

export interface ChurchArticleProps {
  /** The church's id (URL slug). */
  id: string
  geo: ChurchGeo | null
  /** The narrative, already rendered from markdown. */
  html: string
  /** Photographs only. */
  media: MediaRow[]
  /** Clergy named in this narrative, as clergy-index keys. */
  clergy: string[]
  /** The nearest churches, nearest first. */
  nearby: NearbyChurch[]
  /** The cure this church belongs to, or null when the Diocese lists it in none. */
  cure?: CureInfo | null
  href: (path: string) => string
  /** Shows the breadcrumb and a loading line in place of the body. */
  loading?: boolean
  /**
   * In the browser, opens the lightbox. Absent in the static render, where
   * each photograph links to its full-size image instead.
   */
  onOpenImage?: (m: MediaRow) => void
  /** The narrative after its opening (title, meta line, lead). */
  articleRef?: Ref<HTMLElement>
  /** The narrative's opening, shown above the photographs. */
  introRef?: Ref<HTMLElement>
  mediaStripRef?: Ref<HTMLDivElement>
  /** The interactive map. The static render shows a link to the directory map instead. */
  map?: ReactNode
}

/**
 * A church page's content: breadcrumb, photographs, key facts, narrative,
 * location and connections.
 *
 * Pure markup with no router or browser dependencies, so ChurchDetailPage
 * renders it live and scripts/prerender.ts renders the identical HTML into
 * each church's static page. Keep it that way: anything that needs the
 * browser belongs in the page, passed in through props.
 */
export default function ChurchArticle({
  id, geo, html, media, clergy, nearby, cure = null, href, loading = false, onOpenImage, articleRef, introRef, mediaStripRef, map,
}: ChurchArticleProps) {
  // Stable across re-renders. React 19 compares this prop by object identity and
  // rewrites innerHTML whenever it changes — an inline {__html} on every render
  // meant opening the photo lightbox wiped the linkified narrative.
  const { introHtml, articleHtml } = useMemo(() => {
    const { intro, body } = splitIntro(html)
    return { introHtml: { __html: intro }, articleHtml: { __html: body } }
  }, [html])
  const PROSE = `prose md:prose-lg max-w-none
                       prose-headings:font-heading prose-headings:text-crimson
                       prose-p:font-body prose-p:text-gray-700
                       prose-a:text-crimson prose-a:underline prose-a:underline-offset-2`

  const styles = geo?.styles ?? []
  const name = geo?.displayName ?? 'this church'

  // Show the panel only when it carries something the narrative doesn't already
  // say. Photograph count alone isn't a reason to open a "Key Facts" box.
  const hasKeyFacts = Boolean(
    geo && (geo.founded || geo.built || geo.consecrated || geo.building_condition ||
            geo.patron_saint || geo.heritage || styles.length > 0)
  )

  return (
    <main className="max-w-4xl mx-auto px-4 py-10">
      <nav aria-label="Breadcrumb" className="font-body text-sm text-gray-500 mb-6 flex flex-wrap items-center gap-1.5">
        <a href={href('/')} className="text-crimson hover:text-crimson-dark">Home</a>
        <span className="text-gray-300">/</span>
        <a href={href('/churches')} className="text-crimson hover:text-crimson-dark">Churches</a>
        {geo && (
          <>
            <span className="text-gray-300">/</span>
            <a href={href(`/parish/${slugifyParish(geo.parish)}`)} className="text-crimson hover:text-crimson-dark">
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
          {/* The church's name and lead come first: below a photo strip and the
              Key Facts box, the page's title sat half a screen down. */}
          <header ref={introRef} className={`${PROSE} mb-6`} dangerouslySetInnerHTML={introHtml} />

          {/* Photos — strip, or placeholder + contribute prompt */}
          {media.length > 0 ? (
            <div ref={mediaStripRef} className="flex gap-3 overflow-x-auto pb-3 mb-6">
              {media.map((m, i) => {
                const img = (
                  <img
                    src={responsiveSrc(m.url, 400, { height: 300, crop: 'fill' })}
                    srcSet={buildSrcSet(m.url, { widths: [400, 600, 800, 1200], height: 300, crop: 'fill' })}
                    sizes="(max-width: 640px) 50vw, 400px"
                    alt={m.caption}
                    loading={i === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    width={400}
                    height={300}
                    className="h-48 w-auto rounded-lg object-cover"
                  />
                )
                return (
                  <figure key={i} className="shrink-0 m-0">
                    {/* A button, not a click handler on the image, so the lightbox
                        opens from the keyboard too. Without JavaScript the photo
                        links straight to its full-size file. */}
                    {onOpenImage ? (
                      <button
                        type="button"
                        onClick={() => onOpenImage(m)}
                        aria-label={`View larger: ${m.caption || name}`}
                        className="block cursor-zoom-in rounded-lg"
                      >
                        {img}
                      </button>
                    ) : (
                      <a href={responsiveSrc(m.url, 2000)} target="_blank" rel="noopener" className="block rounded-lg">
                        {img}
                      </a>
                    )}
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
                            <a href={contributeMailto(name, 'photo')}
                               className="italic text-gray-500 underline underline-offset-2 decoration-dotted hover:text-crimson">
                              credit not recorded
                            </a>
                          </>
                        )}
                    </figcaption>
                  </figure>
                )
              })}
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
              panel carries only structured detail the prose doesn't state,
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
                          <a href={`${href('/architecture')}?style=${key}`} className="text-crimson hover:text-crimson-dark underline underline-offset-2">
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
            className={PROSE}
            dangerouslySetInnerHTML={articleHtml}
          />

          {geo && (
            <div className="mt-8">
              <h3 className="font-heading text-xl font-semibold text-crimson mb-3">Location</h3>
              {map ?? (
                <p className="font-body text-sm">
                  <a href={`${href('/churches')}?id=${encodeURIComponent(id)}`}
                     className="text-crimson underline underline-offset-2 hover:text-crimson-dark">
                    Open in the directory map &rarr;
                  </a>
                </p>
              )}
              <p className="text-xs text-gray-500 mt-2 font-body">
                {geo.parish} &middot; {geo.lat.toFixed(4)}, {geo.lng.toFixed(4)}
              </p>
            </div>
          )}

          {/* Connections */}
          {geo && (
            <div className="mt-10 pt-6 border-t border-gray-200">
              <h3 className="font-heading text-xl font-semibold text-crimson mb-4">Connections</h3>
              <div className="space-y-4 font-body text-sm">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Parish</span>
                  <a href={href(`/parish/${slugifyParish(geo.parish)}`)} className={CHIP_PRIMARY}>
                    {geo.parish} &rarr;
                  </a>
                </div>
                {/* The cure: the congregations one rector serves, named for its
                    first-listed church. A cure of one church has nothing to link. */}
                {cure && cure.churches.length > 1 && (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Cure</span>
                    {cure.head.id === id ? (
                      <span className="px-3 py-1 rounded-full bg-crimson/10 text-crimson">Cure of {cure.head.name}</span>
                    ) : (
                      <a href={href(`/church/${cure.head.id}`)} className={CHIP_PRIMARY}>
                        Cure of {cure.head.name} &rarr;
                      </a>
                    )}
                    {cure.churches.filter(c => c.id !== id && c.id !== cure.head.id).map(c => (
                      <a key={c.id} href={href(`/church/${c.id}`)} className={CHIP}>
                        {withTown(c.name, c.town)}
                      </a>
                    ))}
                  </div>
                )}
                {clergy.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Clergy</span>
                    {clergy.map(n => (
                      <a key={n} href={`${href('/clergy')}?q=${encodeURIComponent(n)}`} className={CHIP}>
                        {n}
                      </a>
                    ))}
                  </div>
                )}
                {nearby.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 w-24 shrink-0">Nearby</span>
                    {nearby.map(n => (
                      <a key={n.id} href={href(`/church/${n.id}`)} className={CHIP}>
                        {withTown(n.name, n.town)}
                        <span className="text-gray-500"> &middot; {formatKm(n.km)}</span>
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
