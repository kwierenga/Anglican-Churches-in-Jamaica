import { lazy, Suspense, useEffect, useLayoutEffect, type ComponentType, type ReactElement } from 'react'
import { useRoute, navigate } from './lib/router'

// Disable browser scroll-restoration globally; App scrolls every new route to
// the top itself (below), however the navigation happened.
if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
  history.scrollRestoration = 'manual'
}
import { setSeo } from './lib/seo'
import Layout from './components/Layout'
import Header from './components/Header'
import Footer from './components/Footer'

// Lazy-loaded routes: each page is its own chunk, so heavy deps (Leaflet on the
// map/detail pages, marked on church pages) stay out of the initial bundle.
const HomePage = lazy(() => import('./pages/HomePage'))
const DirectoryPage = lazy(() => import('./pages/DirectoryPage'))
const ChurchDetailPage = lazy(() => import('./pages/ChurchDetailPage'))
const ParishPage = lazy(() => import('./pages/ParishPage'))
const ParishesIndex = lazy(() => import('./pages/ParishesIndex'))
const ArchitecturePage = lazy(() => import('./pages/ArchitecturePage'))
const ClergyPage = lazy(() => import('./pages/ClergyPage'))
const About = lazy(() => import('./pages/About'))
const News = lazy(() => import('./pages/News'))
const Glossary = lazy(() => import('./pages/Glossary'))
const History = lazy(() => import('./pages/History'))
const DataPage = lazy(() => import('./pages/DataPage'))
const NotFound = lazy(() => import('./pages/NotFound'))

/**
 * Page modules main.tsx loaded before mounting. A prerendered church or parish
 * page already shows its content, and rendering it through `lazy` would put
 * the Suspense fallback over that content for a frame; the eager module avoids
 * the boundary ever suspending.
 */
export interface EagerPages {
  church?: ComponentType
  parish?: ComponentType
}

// Keep in step with STATIC in scripts/prerender.tsx, which writes the same
// titles and descriptions into each page's HTML.
const DIRECTORY_META = { title: 'Church Directory', description: 'Browse, search and filter all Anglican churches in Jamaica on an interactive map.' }
const ABOUT_META = { title: 'About & Sources', description: 'About this project, and the principal UK and Jamaican sources drawn on in the church narratives.' }

const STATIC_META: Record<string, { title?: string; description?: string }> = {
  '/': { },
  '/churches': DIRECTORY_META,
  '/map': DIRECTORY_META,
  '/parishes': { title: 'Parishes', description: 'The fourteen civil parishes of Jamaica and their Anglican churches.' },
  '/history': { title: 'History', description: 'The history of the Anglican Church in Jamaica from 1655 to the present.' },
  '/about': ABOUT_META,
  '/sources': ABOUT_META,
  '/news': { title: 'News & Events', description: 'Recent news and upcoming events from the Anglican Diocese of Jamaica and the Cayman Islands.' },
  '/glossary': { title: 'Glossary', description: 'Terms and vocabulary used across the site.' },
  '/data': { title: 'Data Coverage', description: 'Maintainer punch-list of what each church entry still needs — photographs, photo credits, architectural style and structured facts.' },
  '/architecture': { title: 'Architecture', description: 'Browse Jamaican Anglican churches by architectural style — Georgian, Gothic Revival, vernacular Caribbean, estate chapels, and post-war modernist.' },
  '/clergy': { title: 'Clergy Index', description: 'Index of clergy — bishops, archbishops, rectors, and priests — named in the church narratives.' },
}

export default function App({ eager = {} }: { eager?: EagerPages }) {
  const route = useRoute()
  const Church = eager.church ?? ChurchDetailPage
  const Parish = eager.parish ?? ParishPage

  // /sources was a thin duplicate of the bibliography now on /about. The URL
  // stays alive for old links and prerendered crawlers, but redirects.
  useEffect(() => {
    if (route === '/sources') navigate('/about', { replace: true })
  }, [route])

  // Start each new route at the top. Without this, following a footer link
  // opened the next page part-way down. (Church and directory pages add their
  // own resets for content that arrives after the first paint.)
  useLayoutEffect(() => {
    if (!location.hash) window.scrollTo(0, 0)
  }, [route])

  useEffect(() => {
    if (route.startsWith('/church/') || route.startsWith('/parish/')) return
    // An unknown route gets an honest title, not the homepage's.
    setSeo(STATIC_META[route] ?? { title: 'Page not found' })
  }, [route])

  let page: ReactElement
  if (route === '/' || route === '') {
    page = <HomePage />
  } else if (route === '/churches' || route === '/map') {
    page = <DirectoryPage />
  } else if (route.startsWith('/church/')) {
    // key={route} forces a fresh mount on every church change -- guarantees
    // a new component instance, fresh state and refs, and scroll at top.
    page = <Church key={route} />
  } else if (route === '/parishes') {
    page = <ParishesIndex />
  } else if (route.startsWith('/parish/')) {
    page = <Parish />
  } else if (route === '/architecture') {
    page = <ArchitecturePage />
  } else if (route === '/clergy') {
    page = <ClergyPage />
  } else if (route === '/history') {
    page = <History />
  } else if (route === '/about') {
    page = <About />
  } else if (route === '/news') {
    page = <News />
  } else if (route === '/sources') {
    page = <About />
  } else if (route === '/glossary') {
    page = <Glossary />
  } else if (route === '/data') {
    page = <DataPage />
  } else {
    page = <NotFound />
  }

  // Directory page has its own full-screen layout, no footer
  const isDirectory = route === '/churches' || route === '/map'

  return (
    <Layout header={<Header />} footer={isDirectory ? null : <Footer />}>
      <Suspense fallback={<div className="grid place-items-center py-24 text-gray-500 font-body">Loading…</div>}>
        {page}
      </Suspense>
    </Layout>
  )
}
