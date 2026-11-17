import type { ReactNode } from 'react'

/**
 * The page frame: skip link, header, the #main landmark, footer.
 *
 * App renders it around the live pages; scripts/prerender.ts renders the same
 * component around each page's static HTML, so the markup React mounts into is
 * the markup already on screen and the swap is invisible.
 */
export default function Layout({ header, footer, children }: {
  header: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[100]
                   focus:bg-white focus:text-crimson focus:font-semibold focus:px-4 focus:py-2 focus:rounded focus:shadow"
      >
        Skip to content
      </a>
      {header}
      <div id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </div>
      {footer}
    </div>
  )
}
