import { useEffect, useMemo, useState } from 'react'
import { marked } from 'marked'
import { useRoute, to } from '../lib/router'
import { setSeo } from '../lib/seo'
import { getCatalog, loadSearchIndex } from '../lib/search'
import { PARISH_BY_SLUG, type ParishInfo } from '../lib/parishes'
import { prerenderedData } from '../lib/prerendered'
import { isMarkdown } from '../lib/content'
import ParishView, { sortParishChurches } from '../components/ParishView'
import type { ChurchRow } from '../lib/schemas'

const CLOUDINARY_BASE = 'https://res.cloudinary.com/kwierenga/image/upload'

export default function ParishPage() {
  const route = useRoute()
  const slug = route.replace('/parish/', '').replace(/[?#].*$/, '')
  const info: ParishInfo | undefined = PARISH_BY_SLUG.get(slug)

  // A prerendered parish page carries its own church rows and story (see
  // lib/prerendered), so the first render is complete; the full catalogue follows.
  const pre = prerenderedData()
  const embedded = pre?.kind === 'parish' && pre.slug === slug ? pre : null

  const [catalog, setCatalog] = useState<ChurchRow[]>(() => embedded?.churches ?? getCatalog())
  useEffect(() => {
    loadSearchIndex().then(() => setCatalog(getCatalog()))
  }, [])

  const churches = useMemo(
    () => (info ? sortParishChurches(catalog.filter(c => c.parish === info.name)) : []),
    [catalog, info],
  )

  // The parish's story, content/parishes/<slug>.md — '' when there is none.
  const [history, setHistory] = useState<string | null>(embedded ? embedded.history : null)
  useEffect(() => {
    if (embedded || !info) return
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}content/parishes/${slug}.md`)
      .then(r => (isMarkdown(r) ? r.text() : ''))
      .then(md => { if (!cancelled) setHistory(md) })
      .catch(() => { if (!cancelled) setHistory('') })
    return () => { cancelled = true }
  }, [slug, embedded, info])
  const historyHtml = useMemo(() => (history ? (marked.parse(history) as string) : ''), [history])

  useEffect(() => {
    // Otherwise an unknown slug kept the previous page's <title>.
    if (!info) { setSeo({ title: 'Parish not found' }); return }
    setSeo({
      title: `${info.name} parish`,
      description: info.blurb,
      image: `${CLOUDINARY_BASE}/w_1200,h_630,c_fill,f_auto,q_auto/${info.heroImage}.jpg`,
      type: 'article',
    })
  }, [info])

  if (!info) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16">
        <h1 className="font-heading text-3xl font-bold text-crimson mb-4">Parish not found</h1>
        <p className="text-gray-600 font-body">
          <a href={to('/churches')} className="text-crimson hover:underline">Browse the church directory &rarr;</a>
        </p>
      </main>
    )
  }

  return <ParishView info={info} churches={churches} href={to} historyHtml={historyHtml} />
}
