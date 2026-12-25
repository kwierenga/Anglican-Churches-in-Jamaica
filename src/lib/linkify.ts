/**
 * Linkify known entity names inside a rendered narrative.
 *
 * Operates on the live DOM of the rendered <article> (after marked output is
 * injected). Conservative by design:
 *  - only the FIRST occurrence of each term is linked,
 *  - whole-word matches only (no linking "St. Ann" inside "St. Ann's Bay"),
 *  - never inside existing links or headings,
 *  - never in the References / Recent coverage tail.
 */
export interface LinkTerm { text: string; href: string }

// Parish names double as dedications and old parish names — "St. Thomas the
// Apostle", "St. Catherine of Alexandria", "St. Thomas-in-the-Vale", "St. Thomas
// Mission" — and linking those to the civil parish page is wrong.
const NOT_A_PARISH_MENTION = /^(?:\s+the\s+(?:Apostle|Evangelist|Baptist|Divine|Martyr|Great|Less|Virgin)\b|\s+of\s+[A-Z]|\s+Mission\b|\s+Magdalene\b|-in-the-)/

function wordBoundedIndex(haystack: string, needle: string): number {
  let from = 0
  while (true) {
    const idx = haystack.indexOf(needle, from)
    if (idx < 0) return -1
    const before = idx === 0 ? '' : haystack[idx - 1]
    const after = haystack[idx + needle.length] ?? ''
    const okBefore = !/[A-Za-z0-9]/.test(before)
    const okAfter = !/[A-Za-z0-9'’]/.test(after)
    const okContext = !NOT_A_PARISH_MENTION.test(haystack.slice(idx + needle.length))
    if (okBefore && okAfter && okContext) return idx
    from = idx + needle.length
  }
}

/** Several roots are one narrative read in order: a term is linked once across all of them. */
export function linkifyArticle(roots: HTMLElement | HTMLElement[], terms: LinkTerm[]) {
  const textNodes: Text[] = []
  for (const root of Array.isArray(roots) ? roots : [roots]) collectText(root, textNodes)
  linkifyNodes(textNodes, terms)
}

function collectText(root: HTMLElement, textNodes: Text[]) {
  // Bound the region: stop at a References / Recent coverage heading.
  let stop: Element | null = null
  root.querySelectorAll('h2, h3').forEach(h => {
    if (!stop && /references|recent coverage|sources/i.test(h.textContent || '')) stop = h
  })

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (stop && (node.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_PRECEDING)) {
        return NodeFilter.FILTER_REJECT // node sits after the stop heading
      }
      let el = node.parentElement
      while (el && el !== root) {
        const t = el.tagName
        if (t === 'A' || t === 'H1' || t === 'H2' || t === 'H3') return NodeFilter.FILTER_REJECT
        el = el.parentElement
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let n: Node | null
  while ((n = walker.nextNode())) textNodes.push(n as Text)
}

function linkifyNodes(textNodes: Text[], terms: LinkTerm[]) {
  const linked = new Set<string>()
  for (const node of textNodes) {
    const text = node.nodeValue || ''
    let best: { term: LinkTerm; idx: number } | null = null
    for (const term of terms) {
      if (linked.has(term.text)) continue
      const idx = wordBoundedIndex(text, term.text)
      if (idx >= 0 && (!best || idx < best.idx)) best = { term, idx }
    }
    if (!best) continue

    const before = text.slice(0, best.idx)
    const after = text.slice(best.idx + best.term.text.length)
    const a = document.createElement('a')
    a.href = best.term.href
    a.textContent = best.term.text
    a.className = 'text-crimson underline underline-offset-2'

    const frag = document.createDocumentFragment()
    if (before) frag.appendChild(document.createTextNode(before))
    frag.appendChild(a)
    if (after) frag.appendChild(document.createTextNode(after))
    node.parentNode?.replaceChild(frag, node)
    linked.add(best.term.text)
  }
}
