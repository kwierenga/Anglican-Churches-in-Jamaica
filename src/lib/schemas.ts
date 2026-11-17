import { z } from 'zod'

export const validParishes = new Set([
  'Kingston','St. Andrew','St. Thomas','Portland','St. Mary','St. Ann',
  'Trelawny','St. James','Hanover','Westmoreland','St. Elizabeth',
  'Manchester','Clarendon','St. Catherine'
])

export const MediaRowSchema = z.object({
  church_id: z.string().min(1),
  type: z.enum(['image','video']),
  url: z.string().min(1),
  caption: z.string().default(''),
  credit: z.string().default(''),
  license: z.string().default(''),
  order: z.coerce.number().int().nonnegative().default(0)
})
export type MediaRow = z.infer<typeof MediaRowSchema>

// Empty CSV cells (or absent columns) become undefined rather than 0/'' so
// optional structured fields stay genuinely empty until filled in.
const emptyToUndef = (v: unknown) => (v === '' || v == null ? undefined : v)

export const ChurchRowSchema = z.object({
  id: z.string().min(1, 'id required'),
  name: z.string().min(1, 'name required'),
  parish: z.string().min(1, 'parish required'),
  // What the building is. "Mission" is deliberately not a class: nearly every
  // congregation without its own rector is a mission of some cure, the data
  // can't say which, and the narratives already describe the cure relationship.
  classification: z.enum(['cathedral','parish_church','church','chapel','ruin']),
  // The congregation's state. The building's state is building_condition.
  status: z.enum(['active','inactive','ruin']),
  lat: z.coerce.number().min(17, 'lat must be within Jamaica').max(19, 'lat must be within Jamaica'),
  lng: z.coerce.number().min(-79, 'lng must be within Jamaica').max(-75, 'lng must be within Jamaica'),
  town: z.string().default(''),
  // Optional structured metadata — real columns, surfaced in the church page
  // Key Facts panel. The three dates mean different things and must not be
  // conflated: a parish founded in 1671 can worship in a building of 1911.
  // Fill one only when a source supports it, and cite it in dates_source.
  /** Year the congregation, mission or parish was first established. */
  founded: z.preprocess(emptyToUndef, z.coerce.number().int().min(1500).max(2100).optional()),
  /** Year the present building was built or completed. */
  built: z.preprocess(emptyToUndef, z.coerce.number().int().min(1500).max(2100).optional()),
  /** Year the present building was consecrated. */
  consecrated: z.preprocess(emptyToUndef, z.coerce.number().int().min(1500).max(2100).optional()),
  dates_source: z.preprocess(emptyToUndef, z.string().optional()),
  /** Set only when the building is damaged or lost while the congregation carries on. */
  building_condition: z.preprocess(emptyToUndef, z.enum(['damaged','destroyed']).optional()),
  /**
   * Id of the cure's first-listed church, as the Diocese groups congregations
   * under one rector; that church carries its own id. Empty when the Diocese no
   * longer lists the congregation. Filled by scripts/sync-cures.ts.
   */
  cure: z.preprocess(emptyToUndef, z.string().optional()),
  patron_saint: z.preprocess(emptyToUndef, z.string().optional()),
  heritage: z.preprocess(emptyToUndef, z.string().optional()),
  // Derived in build-data (not CSV columns); present in search-index.json.
  // `displayName` is `name` disambiguated by town wherever a dedication is
  // shared by more than one church — use it anywhere a name stands alone.
  displayName: z.string().optional(),
  photos: z.coerce.number().int().nonnegative().optional(),
  /** Images for this church with no recorded credit — a provenance gap, not a photo gap. */
  uncredited: z.coerce.number().int().nonnegative().optional(),
  words: z.coerce.number().int().nonnegative().optional(),
  refs: z.coerce.number().int().nonnegative().optional(),
  sections: z.coerce.number().int().nonnegative().optional(),
  /** Percent of narrative words in paragraphs repeated word for word across 5+ churches. */
  shared: z.coerce.number().int().nonnegative().optional(),
  /** URL of the first photograph, for lists that show one. */
  thumb: z.string().optional(),
  styles: z.array(z.string()).optional(),
})
export type ChurchRow = z.infer<typeof ChurchRowSchema>

export interface FeedItem {
  id: string
  date: string
  title: string
  summary: string
  report: string
  category: string
  parish: string | null
  source: string
  url: string
}
