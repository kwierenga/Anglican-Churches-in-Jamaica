export default function Glossary() {
  // Alphabetical. Every classification, status and badge label used on the site
  // is defined here, as are the church offices and bodies the narratives name.
  const terms = [
    ['Archdeacon', 'A senior priest who assists the bishop in overseeing the clergy, churches and property of an archdeaconry — a large division of the diocese.'],
    ['Building damaged / destroyed', 'The state of the building, shown separately from the congregation’s status. Most are Hurricane Melissa losses (October 2025): the congregation carries on, often worshipping elsewhere, while the building is repaired or rebuilt.'],
    ['Canon', 'A title given to senior priests, traditionally members of the cathedral chapter and often conferred in recognition of long service.'],
    ['Cathedral', 'The principal church of a diocese, containing the bishop’s seat (cathedra). The Diocese’s cathedral is St. Jago de la Vega in Spanish Town.'],
    ['Chapel', 'A smaller place of worship — on an estate, at a school or institution, or serving as a chapel of ease.'],
    ['Chapel of ease', 'A chapel built so that people living far from the parish church could worship nearer home, served by the parish clergy.'],
    ['Church', 'A consecrated building for Anglican worship, typically serving a defined community.'],
    ['Cure', 'A charge served by one rector: a principal church together with the outlying churches and missions that share its clergy. Many rural congregations in Jamaica belong to multi-church cures.'],
    ['Deanery', 'A group of neighbouring cures within the diocese, overseen by a rural dean.'],
    ['Diocese', 'The territory under a bishop’s oversight. Jamaica and the Cayman Islands form one diocese.'],
    ['Disestablishment', 'The end, in 1870, of the Anglican Church’s status as Jamaica’s state-established and state-funded church. From then on it governed and supported itself.'],
    ['Emancipation', 'The end of slavery in the British Empire. In Jamaica it came in two stages: the Abolition Act took effect on 1 August 1834, and full freedom followed on 1 August 1838.'],
    ['Inactive', 'A church that still stands but is not known to hold regular services. A church can be inactive without being a ruin.'],
    ['Independence', 'Jamaica became an independent nation on 6 August 1962.'],
    ['Mission', 'A congregation established to extend Anglican ministry to a district without a church of its own, usually served from a nearby church rather than by its own rector. Most rural congregations in Jamaica are missions of a cure. On this site it is not a classification — classification says what the building is — so each narrative states which cure a mission belongs to.'],
    ['Parish', 'One of Jamaica’s 14 civil parishes, the island’s units of local government. Anglican church life was organised around them from the 1660s, and this site groups churches by civil parish.'],
    ['Parish church', 'The principal Anglican church of a civil parish, historically the seat of its rector and the centre of the parish’s religious and civic life. In St. Catherine that role is filled by the Cathedral.'],
    ['Province', 'A group of dioceses under an archbishop. The Diocese of Jamaica and the Cayman Islands belongs to the Church in the Province of the West Indies, founded in 1883.'],
    ['Rector', 'The priest in charge of a parish or cure.'],
    ['Ruin', 'A church building that is no longer structurally intact or usable for worship. On this site it is mostly a status — a church that has fallen into ruin — and, for a site known only by its ruins, a classification.'],
    ['Synod', 'The governing assembly of the diocese, in which the bishop, clergy and elected lay representatives meet to make decisions for the church.'],
    ['Vestry', 'Today, the elected lay body that manages a congregation’s affairs with its rector. In colonial Jamaica the parish vestry was also the local civil government — setting taxes, maintaining roads and administering poor relief — until the reforms that followed the Morant Bay Rebellion of 1865.'],
  ]

  return (
    <main className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="font-heading text-3xl font-bold text-crimson mb-6">Glossary</h1>
      <dl className="space-y-4">
        {terms.map(([term, def]) => (
          <div key={term} className="border-l-4 border-gold pl-4">
            <dt className="font-heading text-lg font-semibold text-gray-900">{term}</dt>
            <dd className="font-body text-gray-600 mt-1">{def}</dd>
          </div>
        ))}
      </dl>
    </main>
  )
}
