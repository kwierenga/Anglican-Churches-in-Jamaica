import type { ChurchData } from './church'

const cache = new Map<string, Promise<ChurchData | null>>()

/**
 * Load one church's data/build/church/<id>.json, once per id for the session.
 * A failed load resolves to null and is not cached, so the next visit retries.
 */
export function loadChurchData(id: string): Promise<ChurchData | null> {
  let p = cache.get(id)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/build/church/${encodeURIComponent(id)}.json`)
      .then(r => (r.ok ? (r.json() as Promise<ChurchData>) : null))
      .catch(() => null)
      .then(d => { if (!d) cache.delete(id); return d })
    cache.set(id, p)
  }
  return p
}
