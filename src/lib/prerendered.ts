import type { ChurchGeo, CureInfo, NearbyChurch } from './church'
import type { ChurchRow, MediaRow } from './schemas'

/**
 * Data the prerender script embeds in a page's HTML so the first React render
 * can be the finished page — no fetch, no "Loading…".
 *
 * scripts/prerender.ts writes it as <script type="application/json"
 * id="acj-page-data"> in the <head>, and marks the root div with
 * data-prerender="church" | "parish" | "shell" so main.tsx knows which page
 * module to load before mounting. The payload describes only the URL the HTML
 * was written for; client-side navigation fetches as usual.
 */
export interface ChurchPayload {
  kind: 'church'
  id: string
  geo: ChurchGeo | null
  media: MediaRow[]
  clergy: string[]
  nearby: NearbyChurch[]
  cure: CureInfo | null
  md: string
}

export interface ParishPayload {
  kind: 'parish'
  slug: string
  churches: ChurchRow[]
  /** content/parishes/<slug>.md, or '' when the parish has no story yet. */
  history: string
}

export type PagePayload = ChurchPayload | ParishPayload

export const PAYLOAD_ID = 'acj-page-data'

let cached: PagePayload | null | undefined

/** The embedded payload, parsed once; null when the page carries none. */
export function prerenderedData(): PagePayload | null {
  if (cached !== undefined) return cached
  cached = null
  if (typeof document === 'undefined') return cached
  try {
    const el = document.getElementById(PAYLOAD_ID)
    if (el?.textContent) cached = JSON.parse(el.textContent) as PagePayload
  } catch {
    cached = null
  }
  return cached
}
