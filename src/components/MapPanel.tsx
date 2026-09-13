import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeatureCollection, Point } from 'geojson'
import type { MapAdapter, ChurchFeature } from '../adapters/MapAdapter'
import LeafletAdapter from '../adapters/LeafletAdapter'
import { useQueryState } from '../lib/state'
import { notifyNavigation } from '../lib/router'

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
      const r = await fetch(`${import.meta.env.BASE_URL}data/build/churches.geo.json`)
      if (!r.ok) return
      const fc = await r.json()
      if (!destroyed) { setData(fc); a.plot(fc) }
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

  return (
    <>
      <div className="absolute z-10 m-2 flex flex-wrap gap-1.5">
        <button onClick={()=>{ setParish(''); adapter?.fitToAll() }}
                className={`px-2 py-0.5 rounded-full text-xs border font-body ${!parish ? 'bg-crimson text-white border-crimson' : 'bg-white/90 border-gray-300 hover:bg-gray-100'}`}>
          All
        </button>
        {parishes.map(p=>(
          <button key={p} onClick={()=> setParish(parish===p ? '' : p)}
                  className={`px-2 py-0.5 rounded-full text-xs border font-body ${parish===p ? 'bg-crimson text-white border-crimson' : 'bg-white/90 border-gray-300 hover:bg-gray-100'}`}>
            {p}
          </button>
        ))}
      </div>
      <div ref={ref} className="w-full h-full" />
    </>
  )
}
