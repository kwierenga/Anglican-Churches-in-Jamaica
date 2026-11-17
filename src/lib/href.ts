/**
 * Build a site href from a logical path and the deploy base:
 * hrefFor('/x/', '/church/foo') -> '/x/church/foo/'.
 *
 * Kept free of browser globals so the prerender script (Node) and the router
 * (browser) build identical URLs from one rule. The router's `to()` wraps it.
 */
export function hrefFor(base: string, path: string): string {
  const clean = path.replace(/^\/+/, '').replace(/\/+$/, '')
  return clean ? `${base}${clean}/` : base
}
