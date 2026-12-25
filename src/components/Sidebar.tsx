import { useEffect, useMemo, useState } from 'react'
import type Fuse from 'fuse.js'
import { useQueryState } from '../lib/state'
import { uniqueValues } from '../lib/utils'
import { loadSearchIndex, getCatalog } from '../lib/search'
import { parishColor } from '../lib/parishes'
import Button from './Button'
import Badge, { statusTone, CONDITION_LABEL } from './Badge'
import type { ChurchRow } from '../lib/schemas'

/** Churches added to the list per "show more" click. */
const PAGE = 50

export default function Sidebar() {
  const [q, setQ] = useQueryState('q', '')
  const [parish, setParish] = useQueryState('parish', '')
  const [klass, setKlass] = useQueryState('class', '')
  const [status, setStatus] = useQueryState('status', '')
  const [needsphoto, setNeedsphoto] = useQueryState('needsphoto', '')
  // Picking a church is a destination (Back returns to the previous one);
  // the filters above only refine the view, so they replace in place.
  const [, setId] = useQueryState('id', '', 'push')

  const [catalog, setCatalog] = useState<ChurchRow[]>([])
  const [fuse, setFuse] = useState<Fuse<ChurchRow> | null>(null)

  useEffect(() => {
    loadSearchIndex().then(f => { setFuse(f); setCatalog(getCatalog()) })
  }, [])

  const parishes = useMemo(() => uniqueValues(catalog, 'parish'), [catalog])
  const classes = useMemo(() => uniqueValues(catalog, 'classification'), [catalog])
  const statuses = useMemo(() => uniqueValues(catalog, 'status'), [catalog])

  const results: ChurchRow[] = q.trim() && fuse ? fuse.search(q).slice(0, 8).map(r => r.item) : []

  const filtered = useMemo(() => catalog.filter(c => {
    if (parish && c.parish !== parish) return false
    if (klass && c.classification !== klass) return false
    if (status && c.status !== status) return false
    if (needsphoto && (c.photos ?? 0) > 0) return false
    return true
  })
    // By parish, then town: the catalogue is in CSV order, where churches whose
    // parish was corrected later sit among another parish's.
    .sort((a, b) => a.parish.localeCompare(b.parish) || (a.town ?? '').localeCompare(b.town ?? '') || a.name.localeCompare(b.name)),
  [catalog, parish, klass, status, needsphoto])

  // The list used to hard-stop at 50 and tell the reader to "narrow down" — but
  // the default, unfiltered view is every church, so the cap bit hardest on
  // the very first thing a visitor sees. Page through instead.
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => { setLimit(PAGE) }, [parish, klass, status, needsphoto])
  const visible = filtered.slice(0, limit)

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-crimson to-crimson-mid border-b-2 border-gold">
        <div className="text-white font-heading font-semibold">
          {filtered.length} of {catalog.length} Churches
        </div>
      </div>

      <div className="p-3 space-y-2 overflow-auto flex-1">
        {/* Search */}
        <div className="relative">
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search church name..."
            aria-label="Search churches"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm font-body
                       focus:border-gold focus:ring-2 focus:ring-gold/20 outline-none"
          />
          {results.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-white border rounded shadow-lg z-10">
              {results.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setId(item.id);                     setQ('')
                  }}
                  className="block w-full text-left px-3 py-2 hover:bg-ivory text-sm font-body"
                >
                  <span className="font-semibold">{item.displayName ?? item.name}</span>
                  <span className="text-xs text-gray-500 ml-1">— {item.parish}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Filters */}
        <select value={parish} onChange={e => setParish(e.target.value)}
                aria-label="Filter by parish"
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm font-body focus:border-gold outline-none">
          <option value="">All Parishes</option>
          {parishes.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={klass} onChange={e => setKlass(e.target.value)}
                aria-label="Filter by classification"
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm font-body focus:border-gold outline-none">
          <option value="">All Classifications</option>
          {classes.map(c => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)}
                aria-label="Filter by status"
                className="w-full border border-gray-300 rounded px-3 py-2 text-sm font-body focus:border-gold outline-none">
          <option value="">All Statuses</option>
          {statuses.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <label className="flex items-center gap-2 text-sm font-body text-gray-700 px-1 py-0.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={needsphoto === '1'}
            onChange={e => setNeedsphoto(e.target.checked ? '1' : '')}
            className="accent-crimson w-4 h-4"
          />
          <span>&#128247; Needs a photo</span>
        </label>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { setQ(''); setParish(''); setKlass(''); setStatus(''); setNeedsphoto(''); setId(''); }}>
            Reset
          </Button>
          <Button variant="outlineGold" size="sm" onClick={() => {
                    const pool = filtered.length > 0 ? filtered : catalog
                    if (pool.length === 0) return
                    const pick = pool[Math.floor(Math.random() * pool.length)]
                    setId(pick.id)
                  }}>
            Surprise Me
          </Button>
        </div>

        {/* Church list */}
        <div className="mt-2 space-y-1">
          {visible.map(c => (
            <button
              key={c.id}
              onClick={() => { setId(c.id) }}
              style={{ borderLeftColor: parishColor(c.parish) }}
              className="block w-full text-left px-3 py-2 rounded text-sm font-body
                         border-l-4 hover:bg-ivory transition-colors"
            >
              <span className="font-semibold text-gray-900">{c.name}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xs text-gray-500">{c.town ? `${c.town}, ` : ''}{c.parish}</span>
                <Badge tone={statusTone(c.status)} className="text-[10px] px-1.5">{c.status}</Badge>
                {c.building_condition && (
                  <Badge tone={c.building_condition} className="text-[10px] px-1.5">
                    {CONDITION_LABEL[c.building_condition]}
                  </Badge>
                )}
              </div>
            </button>
          ))}

          {filtered.length === 0 && (
            <p className="text-sm text-gray-500 px-3 py-4 font-body">
              No churches match these filters.
            </p>
          )}

          {limit < filtered.length && (
            <div className="px-1 pt-2 pb-1 space-y-2">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setLimit(n => n + PAGE)}
              >
                Show {Math.min(PAGE, filtered.length - limit)} more
              </Button>
              <p className="text-xs text-gray-500 text-center">
                Showing {visible.length} of {filtered.length}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
