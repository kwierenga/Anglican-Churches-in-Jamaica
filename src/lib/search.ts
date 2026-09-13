import Fuse from 'fuse.js'
import type { ChurchRow } from './schemas'

// `displayName` is included so a query that names both dedication and town
// ("St. Paul's Chapelton") matches as one string, not just field-by-field.
const KEYS = ['displayName', 'name', 'town']

let _data: ChurchRow[] = []
let _loading: Promise<Fuse<ChurchRow>> | null = null

/**
 * Load the search index once. The in-flight promise is shared, so the several
 * components that ask on first render trigger one fetch rather than one each.
 * A failed load resolves to an empty index and isn't cached, so the next caller
 * retries instead of the whole session being stuck with nothing.
 */
export function loadSearchIndex(): Promise<Fuse<ChurchRow>> {
  if (!_loading) {
    _loading = fetch(`${import.meta.env.BASE_URL}data/build/search-index.json`)
      .then(res => {
        if (!res.ok) throw new Error(`search-index.json: HTTP ${res.status}`)
        return res.json() as Promise<ChurchRow[]>
      })
      .then(rows => {
        _data = rows
        return new Fuse(_data, { keys: KEYS, threshold: 0.3 })
      })
      .catch(() => {
        _loading = null
        return new Fuse<ChurchRow>([], { keys: KEYS, threshold: 0.3 })
      })
  }
  return _loading
}

export function getCatalog(){ return _data }
