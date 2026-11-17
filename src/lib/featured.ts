/**
 * The homepage's hand-picked photographs. Each tile names its church, so the
 * page needs no media index to link it; scripts/build-data.ts checks that
 * every image here is in data/media.csv under that church and fails the
 * build otherwise, so a tile can never be a dead end.
 */
export interface FeaturedImage {
  /** Cloudinary public id, as in data/media.csv. */
  img: string
  /** Church id. */
  id: string
}

/** Curated exemplars. The Cathedral is deliberately absent — it is the hero. */
export const FEATURED: (FeaturedImage & { name: string; loc: string })[] = [
  { img: 'falmouth-1_f1ngmy', name: "St. Peter's Parish Church", loc: 'Falmouth, Trelawny', id: 'st-peter-s-parish-church-falmouth-trelawny' },
  { img: 'black-river-1_mtzfuc', name: "St. John's Parish Church", loc: 'Black River, St. Elizabeth', id: 'st-john-s-parish-church-black-river-st-elizabeth' },
  { img: 'lucea-1_ylkphu', name: 'Hanover Parish Church', loc: 'Lucea, Hanover', id: 'hanover-parish-church-lucea-hanover' },
  { img: 'montego-bay-1_j6tuwf', name: 'St. James Parish Church', loc: 'Montego Bay, St. James', id: 'st-james-parish-church-sam-sharpe-square-st-james' },
]

/** Gallery strip. Every tile leads to its church. */
export const GALLERY: FeaturedImage[] = [
  { img: 'port-antonio-1_axr4uq', id: 'christ-church-parish-church-port-antonio-portland' },
  { img: 'morant-bay-1_iipt39', id: 'christ-church-morant-bay-st-thomas' },
  { img: 'st-andrew-1_souv07', id: 'st-andrew-parish-church-half-way-tree-st-andrew' },
  { img: 'port-maria-1_vbewjz', id: 'st-mary-parish-church-port-maria-st-mary' },
  { img: 'lacovia-1_h8jutk', id: 'st-thomas-lacovia-st-elizabeth' },
  { img: 'may-pen-1_qnspzn', id: 'st-gabriel-s-may-pen-clarendon' },
  { img: 'st-anns-bay-1_vflxsr', id: 'st-ann-parish-church-st-ann-s-bay-st-ann' },
  { img: 'black-river-2_jjvifi', id: 'st-john-s-parish-church-black-river-st-elizabeth' },
]
