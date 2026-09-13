import type { FeedItem } from './schemas'
import { PARISHES } from './parishes'
import { to } from './router'

/** Publisher home pages, for notices that never carried an article URL. */
const SOURCE_HOME: Record<string, string> = {
  'Anglican Diocese of Jamaica': 'https://www.anglicandioceseja.org/',
  'Anglican Communion News Service': 'https://www.anglicannews.org/',
  'Jamaica National Heritage Trust': 'http://www.jnht.com/',
  'Jamaica Gleaner': 'https://jamaica-gleaner.com/',
}

/**
 * Today's date on the island, as YYYY-MM-DD. Events are Jamaican, so "upcoming"
 * is judged by Jamaica's calendar: a UTC date turned tomorrow's events into past
 * news from 7 pm local time. Call it at render time, not at module load, so a
 * page left open overnight doesn't keep yesterday's split.
 */
export function todayInJamaica(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Jamaica' })
}

/** '2026-04-05' -> '5 April 2026'; '' for a missing or malformed date, never "Invalid Date". */
export function formatFeedDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
  const d = new Date(`${date}T00:00:00`)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export interface FeedLink {
  href: string
  external: boolean
  /** Call to action shown on the card — describes where the link actually goes. */
  label: string
}

/**
 * Resolve a destination for a feed item. Scraped items carry the article URL;
 * hand-entered diocesan notices often don't, and a card that can't be opened is
 * a dead end — so those fall back to the parish page they concern, and failing
 * that to the publisher's own site. The label always names the real destination
 * rather than implying an article that isn't there.
 */
export function feedLink(item: FeedItem): FeedLink | null {
  if (item.url) return { href: item.url, external: true, label: 'Read full article' }

  const parish = item.parish ? PARISHES.find(p => p.name === item.parish) : undefined
  if (parish) return { href: to(`/parish/${parish.slug}`), external: false, label: `Churches in ${parish.name}` }

  const home = SOURCE_HOME[item.source]
  if (home) return { href: home, external: true, label: `More from ${item.source}` }

  return null
}
