import { useMemo } from 'react'
import { responsiveSrc } from '../lib/cloudinary'
import { parishColor, type ParishInfo } from '../lib/parishes'
import Button from './Button'
import Badge, { CONDITION_LABEL } from './Badge'
import type { ChurchRow } from '../lib/schemas'

const CLOUDINARY_BASE = 'https://res.cloudinary.com/kwierenga/image/upload'

const CLASSIFICATION_LABEL: Record<ChurchRow['classification'], string> = {
  cathedral: 'Cathedral',
  parish_church: 'Parish Church',
  church: 'Church',
  chapel: 'Chapel',
  ruin: 'Ruin',
}

const CLASSIFICATION_ORDER: Record<ChurchRow['classification'], number> = {
  cathedral: 0,
  parish_church: 1,
  church: 2,
  chapel: 3,
  ruin: 4,
}

/** The parish's churches in display order: by class, then by name. */
export function sortParishChurches(rows: ChurchRow[]): ChurchRow[] {
  return [...rows].sort((a, b) => {
    const ca = CLASSIFICATION_ORDER[a.classification] ?? 9
    const cb = CLASSIFICATION_ORDER[b.classification] ?? 9
    if (ca !== cb) return ca - cb
    return a.name.localeCompare(b.name)
  })
}

/**
 * A parish page's content: hero, photo coverage, and the churches grouped by
 * state. Pure markup — ParishPage renders it live, scripts/prerender.ts
 * renders the same HTML into the static page — so nothing here may touch the
 * router or the browser.
 */
export default function ParishView({ info, churches, href, historyHtml = '' }: {
  info: ParishInfo
  /** This parish's churches, already sorted (see sortParishChurches). */
  churches: ChurchRow[]
  href: (path: string) => string
  /** The parish's story (content/parishes/<slug>.md), rendered from markdown. */
  historyHtml?: string
}) {
  const heroUrl = `${CLOUDINARY_BASE}/${info.heroImage}.jpg`
  // Stable identity: React 19 rewrites innerHTML whenever this object changes.
  const story = useMemo(() => ({ __html: historyHtml }), [historyHtml])
  const active = churches.filter(c => c.status === 'active')
  const ruins = churches.filter(c => c.classification === 'ruin' || c.status === 'ruin')
  const inactive = churches.filter(c => c.status === 'inactive' && c.classification !== 'ruin')
  const accent = parishColor(info.name)

  // Photo coverage varies a lot by parish (23% to 90%), so state it here rather
  // than leaving visitors to discover the gaps church by church.
  const photographed = churches.filter(c => (c.photos ?? 0) > 0).length
  const coverage = churches.length ? Math.round((photographed / churches.length) * 100) : 0

  return (
    <main>
      <section
        className="relative min-h-[45vh] flex items-center justify-center text-center bg-cover bg-center"
        style={{ backgroundImage: `url('${responsiveSrc(heroUrl, 1600, { extra: 'e_blur:200' })}')` }}
      >
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(140deg, rgba(107,0,0,0.80) 0%, rgba(58,26,46,0.75) 45%, rgba(30,45,78,0.80) 100%)' }}
        />
        <div className="relative z-10 px-4 max-w-3xl py-10">
          <p className="text-gold-bright text-xs font-semibold tracking-[0.2em] uppercase mb-2">{info.region}</p>
          <h1 className="font-heading text-4xl md:text-5xl font-bold text-white leading-tight mb-4">
            {info.name}
          </h1>
          <hr className="w-16 h-[3px] bg-gold-bright border-0 mx-auto my-4" />
          <p className="font-body text-lg text-white/90 leading-relaxed">
            {info.blurb}
          </p>
          <div className="mt-6 flex flex-wrap justify-center items-center gap-3 text-sm">
            <Button href={`${href('/churches')}?parish=${encodeURIComponent(info.name)}`} variant="primary" size="sm">
              View on map &rarr;
            </Button>
            <span className="inline-flex items-center text-white/80 font-body">
              {churches.length} Anglican {churches.length === 1 ? 'church' : 'churches'}
            </span>
            {historyHtml && (
              <a href="#story" className="inline-flex items-center text-gold-bright hover:text-white font-body underline underline-offset-4">
                The parish&rsquo;s story &darr;
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Parish accent, matching this parish's colour on the map. */}
      <div className="h-1.5" style={{ backgroundColor: accent }} />

      <section className="py-12 bg-ivory">
        <div className="max-w-site mx-auto px-4">
          <p className="text-xs font-semibold tracking-widest text-crimson-mid uppercase mb-2">Browse</p>
          <h2 className="font-heading text-2xl font-bold text-crimson mb-4">
            Churches in {info.name}
            <span className="block w-16 h-[3px] mt-3" style={{ backgroundColor: accent }} />
          </h2>

          {churches.length > 0 && (
            <p className="font-body text-sm text-gray-600 mb-6">
              <strong className="text-gray-800">{photographed} of {churches.length}</strong> photographed ({coverage}%).{' '}
              {photographed < churches.length && (
                <a href={`${href('/churches')}?parish=${encodeURIComponent(info.name)}&needsphoto=1`}
                   className="text-crimson underline underline-offset-2 hover:text-crimson-dark">
                  See the {churches.length - photographed} still needing a photograph &rarr;
                </a>
              )}
            </p>
          )}

          {churches.length === 0 && (
            <p className="text-gray-500 font-body">No churches indexed for this parish yet.</p>
          )}

          {active.length > 0 && <ChurchGroup title="Active" churches={active} accent={accent} href={href} />}
          {inactive.length > 0 && <ChurchGroup title="Inactive" churches={inactive} accent={accent} href={href} />}
          {ruins.length > 0 && <ChurchGroup title="Ruins & remnants" churches={ruins} accent={accent} href={href} />}
        </div>
      </section>

      {/* The parish's story: the history its church narratives used to repeat
          one by one, told once here (content/parishes). */}
      {historyHtml && (
        <section id="story" className="py-12 bg-white scroll-mt-20">
          <div className="max-w-3xl mx-auto px-4">
            <p className="text-xs font-semibold tracking-widest text-crimson-mid uppercase mb-2">History</p>
            <h2 className="font-heading text-2xl font-bold text-crimson mb-6">
              The story of {info.name}
              <span className="block w-16 h-[3px] mt-3" style={{ backgroundColor: accent }} />
            </h2>
            <div
              className="prose md:prose-lg max-w-none
                         prose-headings:font-heading prose-headings:text-crimson
                         prose-p:font-body prose-p:text-gray-700
                         prose-a:text-crimson prose-a:underline prose-a:underline-offset-2"
              dangerouslySetInnerHTML={story}
            />
          </div>
        </section>
      )}
    </main>
  )
}

function ChurchGroup({ title, churches, accent, href }: {
  title: string
  churches: ChurchRow[]
  accent: string
  href: (path: string) => string
}) {
  return (
    <div className="mb-10">
      <h3 className="font-heading text-lg font-semibold text-gray-700 mb-4">{title} <span className="text-gray-500 font-normal">· {churches.length}</span></h3>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {churches.map(c => (
          <a
            key={c.id}
            href={href(`/church/${c.id}`)}
            style={{ borderLeftColor: accent }}
            className="group bg-white border border-gray-200 border-l-4 rounded-lg p-4 hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-heading text-base font-semibold text-gray-900 group-hover:text-crimson transition-colors leading-tight">
                {c.name}
              </h4>
              <Badge>{CLASSIFICATION_LABEL[c.classification]}</Badge>
            </div>
            {c.town && <p className="text-sm text-gray-500 mt-1 font-body">{c.town}</p>}
            {c.building_condition && (
              <Badge tone={c.building_condition} className="mt-2">{CONDITION_LABEL[c.building_condition]}</Badge>
            )}
          </a>
        ))}
      </div>
    </div>
  )
}
