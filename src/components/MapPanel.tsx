import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeatureCollection, Point } from 'geojson'
import type { MapAdapter, ChurchFeature } from '../adapters/MapAdapter'
import LeafletAdapter from '../adapters/LeafletAdapter'
import { useQueryState } from '../lib/state'
import { notifyNavigation } from '../lib/router'
import { getCatalog, loadSearchIndex } from '../lib/search'

async function createAdapter(): Promise<MapAdapter> {
  if (import.meta.env.VITE_MAP_ADAPTER === 'arcgis') {
    const { default: ArcGISAdapter } = await import('../adapters/ArcGISAdapter')
    return new ArcGISAdapter()
  }
  return new LeafletAdapter()
}

interface MapPanelProps {
  editing?: boolean
  onEditMove?: (lat: number, lng: number) => void
}

export default function MapPanel({ editing, onEditMove }: MapPanelProps){
  const ref = useRef<HTMLDivElement>(null)
  const [adapter, setAdapter] = useState<MapAdapter>()
  const [data, setData] = useState<FeatureCollection<Point, ChurchFeature['properties']> | null>(null)
  const [parish, setParish] = useQueryState('parish','')
  const [id] = useQueryState('id','')
  const [klass] = useQueryState('class','')
  const [status] = useQueryState('status','')
  const [needsphoto] = useQueryState('needsphoto','')

  const parishes = useMemo(()=>{
    if(!data) return []
    const set = new Set(data.features.map(f=>f.properties!.parish))
    return [...set].sort()
  },[data])

  useEffect(()=>{
    let destroyed = false
    let adapterRef: MapAdapter | undefined
    createAdapter().then(async a => {
      if (destroyed) { a.destroy(); return }
      adapterRef = a
      // init can be async (ArcGIS loads its SDK first); plotting before it
      // resolves would find no view to draw on.
      await a.init(ref.current!, { onSelectChurch: (cid)=> {
        const p = new URLSearchParams(location.search); p.set('id', cid)
        // Selecting a church is a destination, so it gets a history entry.
        history.pushState({}, '', `${location.pathname}?${p.toString()}${location.hash}`)
        notifyNavigation()
      }})
      if (destroyed) return
      setAdapter(a)
      // The catalogue the sidebar and search already load is the map's data
      // too; fetching churches.geo.json as well was the same list twice.
      await loadSearchIndex()
      const rows = getCatalog()
      if (destroyed || rows.length === 0) return
      const fc: FeatureCollection<Point, ChurchFeature['properties']> = {
        type: 'FeatureCollection',
        features: rows.map(c => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
          properties: {
            id: c.id, name: c.name, displayName: c.displayName, parish: c.parish,
            classification: c.classification, status: c.status, photos: c.photos,
          },
        })),
      }
      setData(fc)
      a.plot(fc)
    }).catch(err => console.warn('Map failed to initialise:', err))
    return ()=>{ destroyed = true; adapterRef?.destroy() }
  },[])

  // Filter, then frame the result, in one effect. Separately, a parish zoom ran
  // first and the filter's own fit-to-markers immediately replaced it, so the
  // tuned parish views never showed. While a church is selected the view stays
  // on that church rather than jumping back out.
  useEffect(()=>{
    if(!adapter || !data) return
    adapter.setFilter(p=>{
      const okParish = parish ? p.parish===parish : true
      const okClass  = klass ? p.classification===klass : true
      const okStatus = status ? p.status===status : true
      const okPhoto  = needsphoto ? !(p.photos && p.photos > 0) : true
      return okParish && okClass && okStatus && okPhoto
    })
    if (id) return
    if(parish) adapter.fitToParish(parish); else adapter.fitToAll()
  },[parish, klass, status, needsphoto, id, adapter, data])

  // Edit mode: click map to reposition pin
  useEffect(() => {
    if (!adapter) return
    adapter.setEditMode(!!editing, editing ? onEditMove : undefined)
  }, [editing, adapter, onEditMove])

  // Must be LAST so highlight survives setFilter replot
  useEffect(()=>{
    if(!adapter || !data || !id) return
    adapter.flyToChurch(id)
  },[id, adapter, data])

  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-xs border font-body
     ${active ? 'bg-crimson text-white border-crimson' : 'bg-white/90 border-gray-300 hover:bg-gray-100'}`

  return (
    <div className="flex h-full flex-col">
      {/* Parish chips. Below lg they are one scrolling row above the map —
          fifteen chips used to wrap into several rows over a map that had
          only 55% of a phone screen. From lg they float over the map, stopping
          short of the layer switcher in the top-right corner. */}
      <div
        className="shrink-0 flex gap-1.5 overflow-x-auto px-2 py-1.5 bg-white border-b border-gray-200
                   [scrollbar-width:none] [&::-webkit-scrollbar]:hidden
                   lg:absolute lg:left-2 lg:right-36 lg:top-2 lg:z-10 lg:flex-wrap lg:overflow-visible
                   lg:p-0 lg:bg-transparent lg:border-0"
      >
        <button onClick={()=>{ setParish(''); adapter?.fitToAll() }} className={chip(!parish)}>
          All
        </button>
        {parishes.map(p=>(
          <button key={p} onClick={()=> setParish(parish===p ? '' : p)} className={chip(parish===p)}>
            {p}
          </button>
        ))}
      </div>
      <div ref={ref} className="flex-1 min-h-0" />
    </div>
  )
}
