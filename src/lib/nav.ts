/**
 * Site navigation, in one place. The header and footer render these in the
 * browser, and scripts/prerender.ts renders the same lists into every static
 * page, so a link added here appears everywhere at once.
 */
export interface NavLink {
  path: string
  label: string
  /** Also active for routes under this prefix (e.g. /parish/x lights up "Parishes"). */
  match?: string
}

export const NAV_LINKS: NavLink[] = [
  { path: '/', label: 'Home' },
  { path: '/churches', label: 'Churches' },
  { path: '/parishes', label: 'Parishes', match: '/parish' },
  { path: '/architecture', label: 'Architecture' },
  { path: '/clergy', label: 'Clergy' },
  { path: '/history', label: 'History' },
  { path: '/news', label: 'News' },
  { path: '/about', label: 'About' },
]

export const FOOTER_LINKS: NavLink[] = [
  { path: '/churches', label: 'Churches' },
  { path: '/parishes', label: 'Parishes' },
  { path: '/architecture', label: 'Architecture' },
  { path: '/clergy', label: 'Clergy' },
  { path: '/history', label: 'History' },
  { path: '/news', label: 'News & Events' },
  // /about carries the full bibliography (the old /sources page was a thin,
  // partly inaccurate duplicate and now redirects here).
  { path: '/about', label: 'About & Sources' },
  { path: '/glossary', label: 'Glossary' },
  // /data is a maintainer punch-list, not visitor-facing — reachable by URL,
  // deliberately unlinked and noindexed.
]

/** Whether a nav link describes the current route. */
export function isNavActive(route: string, link: NavLink): boolean {
  return route === link.path
    || (link.path !== '/' && route.startsWith(link.path + '/'))
    || (link.match ? route.startsWith(link.match) : false)
}
