import { useCallback, useSyncExternalStore } from 'react'
import { subscribeNavigation, notifyNavigation } from './router'

/**
 * URL query-string state (`?parish=Kingston&class=cathedral`).
 *
 * The snapshot is `location.search` itself, read fresh each time — a string, so
 * useSyncExternalStore compares it by value. It used to be a module-level copy
 * refreshed only on popstate, but link clicks navigate with pushState, which
 * fires no popstate, so coming back to the directory showed the previous
 * visit's filters under a URL that said something else.
 */
const getSnapshot = () => location.search

export type HistoryMode = 'push' | 'replace'

/**
 * `mode` decides whether a change creates a history entry. Filters and typing
 * refine the view in place — pushing made every keystroke a stop on the Back
 * button. Selecting a church is a destination, so those callers pass 'push'.
 */
export function useQueryState(key: string, initial: string, mode: HistoryMode = 'replace'){
  const search = useSyncExternalStore(subscribeNavigation, getSnapshot)
  const params = new URLSearchParams(search)
  const value = params.get(key) ?? initial
  const setValue = useCallback((v: string)=>{
    const current = new URLSearchParams(location.search)
    const p = new URLSearchParams(location.search)
    if(v===''||v==null) p.delete(key); else p.set(key, v)
    if (p.toString() === current.toString()) return
    const qs = p.toString()
    // Preserve the current pathname (history routing) when updating query params.
    const url = location.pathname + (qs ? `?${qs}` : '') + location.hash
    if (mode === 'push') history.pushState({}, '', url)
    else history.replaceState({}, '', url)
    notifyNavigation()
  },[key, mode])
  return [value, setValue, params] as const
}
