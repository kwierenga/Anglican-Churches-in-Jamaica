export interface ParishInfo {
  slug: string
  name: string
  region: string
  heroImage: string
  blurb: string
}

export const PARISHES: ParishInfo[] = [
  {
    slug: 'kingston',
    name: 'Kingston',
    region: 'South coast',
    // Kingston Parish Church. This was St. Andrew's Half-Way-Tree photograph —
    // the same image as the St. Andrew parish below.
    heroImage: 'v1776212461/churches/kingston-parish-church-st-thomas-the-apostle-kingston-parade-king-st-kingston-1',
    blurb:
      'The capital parish. Kingston rose from the ruins of Port Royal after the 1692 earthquake on 200 acres purchased from Sir William Beeston — Colonel Barry’s Hog Crawle — and became Jamaica’s official capital in 1872.',
  },
  {
    slug: 'st-andrew',
    name: 'St. Andrew',
    region: 'South coast',
    heroImage: 'st-andrew-1_souv07',
    blurb:
      'Originally called Liguanea, St. Andrew was one of the original 1664 parishes. St. Andrew Parish Church at Half-Way-Tree (founded 1664, current building 1700) is one of the oldest Anglican churches in Jamaica, with registers that begin in 1664. Amalgamated with Kingston as the Corporate Area in 1923.',
  },
  {
    slug: 'st-thomas',
    name: 'St. Thomas',
    region: 'South-east',
    heroImage: 'morant-bay-1_iipt39',
    blurb:
      'Great sugar parish of eastern Jamaica. Christ Church, Morant Bay, was still being built in 1865 when Paul Bogle’s Rebellion broke out at the courthouse nearby — the most consequential civil uprising in 19th-century Jamaica and the event that ended the House of Assembly. The church was consecrated in 1874.',
  },
  {
    slug: 'portland',
    name: 'Portland',
    region: 'North-east',
    heroImage: 'port-antonio-1_axr4uq',
    blurb:
      'Formed in 1723 from parts of St. George and St. Thomas in the East. Home to Moore Town, the main settlement of the Windward Maroons, on the 500 acres patented to their leader Nanny in 1740.',
  },
  {
    slug: 'st-mary',
    name: 'St. Mary',
    region: 'North coast',
    heroImage: 'port-maria-1_vbewjz',
    blurb:
      'Site of Tacky’s Revolt (1760), the most significant slave rebellion in the West Indies between the 1733 St. John insurrection and the Haitian Revolution. Holy Trinity Retreat (c. 1835) is the oldest standing Anglican church in the parish.',
  },
  {
    slug: 'st-ann',
    name: 'St. Ann',
    region: 'North coast',
    heroImage: 'st-anns-bay-1_vflxsr',
    blurb:
      'Jamaica’s "Garden Parish". Cradle of the nation from its Spanish settlement at Sevilla la Nueva. Birthplace of National Hero Marcus Garvey and of Bob Marley. St. Mark’s Brown’s Town (1805) was founded by the Irish planter Hamilton Brown.',
  },
  {
    slug: 'trelawny',
    name: 'Trelawny',
    region: 'North coast',
    heroImage: 'falmouth-1_f1ngmy',
    blurb:
      'Carved from St. James in 1770. Falmouth — laid out in 1769 on land bought from Edward Barrett — is one of the finest surviving Georgian towns in the Caribbean. St. Peter’s Parish Church (1794–96), built on land Barrett gave, is its Anglican centrepiece.',
  },
  {
    slug: 'st-james',
    name: 'St. James',
    region: 'North coast',
    heroImage: 'montego-bay-1_j6tuwf',
    blurb:
      'Montego Bay is Jamaica’s second city. St. James Parish Church, begun in 1775, stands a short walk from Sam Sharpe Square, where National Hero Sam Sharpe — the Baptist deacon who led the 1831–32 Baptist War — was executed in 1832.',
  },
  {
    slug: 'hanover',
    name: 'Hanover',
    region: 'North-west',
    heroImage: 'lucea-1_ylkphu',
    blurb:
      'Formed in 1723 from parts of both Westmoreland and St. James. Hanover Parish Church at Lucea, built in 1725, is the oldest building in the parish and stands opposite the harbour and Fort Charlotte.',
  },
  {
    slug: 'westmoreland',
    name: 'Westmoreland',
    region: 'West',
    heroImage: 'savannah-la-mar-1_lljfrb',
    blurb:
      'Jamaica’s westernmost parish. St. George’s Savanna-la-Mar has faced repeated catastrophic hurricanes (1748, 1780, 1912). Peter Beckford’s name survives at Petersfield.',
  },
  {
    slug: 'st-elizabeth',
    name: 'St. Elizabeth',
    region: 'South-west',
    heroImage: 'black-river-2_jjvifi',
    blurb:
      'One of Jamaica’s early parishes, recorded by 1671. Black River was once the wealthiest town in Jamaica thanks to logwood exports. St. John’s Black River is a yellow-brick landmark of the south-west coast. Hurricane Melissa (2025) struck this coast hardest.',
  },
  {
    slug: 'manchester',
    name: 'Manchester',
    region: 'Central highlands',
    heroImage: 'mandeville-1_iil8jb',
    blurb:
      'Created in December 1814 and named for the Duke of Manchester, then Governor. Mandeville was laid out at 2,000 ft elevation as a cool-climate administrative centre. St. Mark’s Mandeville’s organ loft was used as a jail during the 1831–32 Baptist War.',
  },
  {
    slug: 'clarendon',
    name: 'Clarendon',
    region: 'South-central',
    heroImage: 'may-pen-1_qnspzn',
    blurb:
      'Absorbed the ancient parish of Vere in 1867 under Law 20, which made May Pen — named for Rev. William May (b. 1695) — its chief town; the parish capital moved there from Chapelton in 1938. St. Peter’s, Alley (parish founded 1671, present church c. 1715) is the third-oldest surviving Anglican church in Jamaica.',
  },
  {
    slug: 'st-catherine',
    name: 'St. Catherine',
    region: 'South-central',
    heroImage: 'spanish-town-1_fdfjqi',
    blurb:
      'Contains Spanish Town — Jamaica’s capital from 1534 to 1872 — and the Cathedral of St. Jago de la Vega, the oldest Anglican cathedral in the former British colonies. Bishop Lipscomb was enthroned here as first Bishop of Jamaica on 15 February 1825.',
  },
]

/**
 * Parish accent colours — the single source of truth, shared by the Leaflet map
 * and the rest of the UI so a parish looks the same wherever you meet it.
 *
 * These are saturated map colours, not brand colours: use them for accent bars,
 * dots, and rules. None of them is safe as text on a light background.
 */
export const PARISH_COLOR: Record<string, string> = {
  'kingston':      '#C0392B',
  'st. andrew':    '#2471A3',
  'st. catherine': '#1E8449',
  'clarendon':     '#7D3C98',
  'manchester':    '#D35400',
  'st. elizabeth': '#1ABC9C',
  'westmoreland':  '#E74C3C',
  'hanover':       '#3498DB',
  'st. james':     '#27AE60',
  'trelawny':      '#8E44AD',
  'st. ann':       '#F39C12',
  'st. mary':      '#16A085',
  'portland':      '#2C3E50',
  'st. thomas':    '#D4AC0D',
}

/** Accent colour for a parish by display name; grey when unrecognised. */
export function parishColor(name: string | undefined): string {
  return (name && PARISH_COLOR[name.toLowerCase()]) || '#888888'
}

export const PARISH_BY_NAME = new Map(PARISHES.map(p => [p.name.toLowerCase(), p]))
export const PARISH_BY_SLUG = new Map(PARISHES.map(p => [p.slug, p]))

export function slugifyParish(name: string): string {
  return name.toLowerCase().replace(/\./g, '').replace(/\s+/g, '-')
}
