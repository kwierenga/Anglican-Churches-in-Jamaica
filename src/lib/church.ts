import type { MediaRow } from './schemas'

/** A neighbouring church, as build-data lists the five nearest. */
export interface NearbyChurch {
  id: string
  /** displayName: the dedication, with the town where the dedication is shared. */
  name: string
  town: string
  parish: string
  km: number
}

/** A church of the same cure, as build-data lists them. */
export interface CureChurch {
  id: string
  /** displayName: the dedication, with the town where the dedication is shared. */
  name: string
  town: string
  parish: string
}

/**
 * The cure a church belongs to: the Diocese's grouping of congregations under
 * one rector, named here for its first-listed church (the `cure` column).
 */
export interface CureInfo {
  /** The cure's first-listed church, where the rectory is. */
  head: CureChurch
  /** Every church of the cure: the head first, then the rest by name. */
  churches: CureChurch[]
}

/** data/build/church/<id>.json — what a church page needs beyond its narrative. */
export interface ChurchData {
  geo: ChurchGeo
  media: MediaRow[]
  clergy: string[]
  nearby: NearbyChurch[]
  /** Null when the Diocese no longer lists the congregation in any cure. */
  cure: CureInfo | null
}

/**
 * The structured facts a church page shows beside its narrative. Built from a
 * churches.geo.json feature by the page in the browser and by the prerender
 * script at build time, through the same function, so both see one shape.
 */
export interface ChurchGeo {
  lat: number
  lng: number
  name: string
  /** `name` disambiguated by town where the dedication is shared (see build-data). */
  displayName: string
  parish: string
  town?: string
  classification?: string
  status?: string
  styles?: string[]
  founded?: number
  built?: number
  consecrated?: number
  dates_source?: string
  building_condition?: 'damaged' | 'destroyed'
  patron_saint?: string
  heritage?: string
}

/** GeoJSON feature properties as build-data writes them. */
export interface ChurchGeoProps {
  id: string
  name: string
  displayName?: string
  parish: string
  town?: string
  classification?: string
  status?: string
  styles?: string[]
  founded?: number
  built?: number
  consecrated?: number
  dates_source?: string
  building_condition?: 'damaged' | 'destroyed'
  patron_saint?: string
  heritage?: string
}

export function churchGeoFrom(p: ChurchGeoProps, lng: number, lat: number): ChurchGeo {
  return {
    lat,
    lng,
    name: p.name,
    displayName: p.displayName ?? p.name,
    parish: p.parish,
    town: p.town,
    classification: p.classification,
    status: p.status,
    styles: p.styles ?? [],
    founded: p.founded,
    built: p.built,
    consecrated: p.consecrated,
    dates_source: p.dates_source,
    building_condition: p.building_condition,
    patron_saint: p.patron_saint,
    heritage: p.heritage,
  }
}

/**
 * Marks a rendered narrative's introduction as the crimson lead (`church-lead`
 * in theme.css): the first paragraph that isn't the bold
 * "Parish · Class · status" line. Done on the HTML string, not the DOM, so the
 * static page and the live one carry the same markup.
 */
export function markLead(html: string): string {
  let done = false
  return html.replace(/<p>([\s\S]*?)<\/p>/g, (whole, inner: string) => {
    if (done || (inner.startsWith('<strong>') && inner.includes('·'))) return whole
    done = true
    return `<p class="church-lead">${inner}</p>`
  })
}

/**
 * Splits a marked-up narrative into its opening (title, meta line, lead) and
 * the rest, so the church page can put the name above the photographs and Key
 * Facts rather than below them. Cuts after the lead paragraph; failing that,
 * before the first section heading; failing both, everything is body.
 */
export function splitIntro(html: string): { intro: string; body: string } {
  const lead = html.indexOf('<p class="church-lead">')
  let cut = lead >= 0 ? html.indexOf('</p>', lead) : -1
  if (cut >= 0) cut += '</p>'.length
  else cut = html.indexOf('<h2')
  if (cut <= 0) return { intro: '', body: html }
  return { intro: html.slice(0, cut), body: html.slice(cut) }
}

/**
 * The first real paragraph of a narrative, as plain text, for meta descriptions.
 * Skips the title and the bold "Parish · Class · status" line.
 */
export function leadFromMarkdown(md: string): string | undefined {
  const para = md.split(/\n\s*\n/).find(p => !p.startsWith('#') && !p.startsWith('**') && p.trim().length > 40)
  if (!para) return undefined
  return para
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}
