/**
 * True when a narrative fetch really returned markdown. A host's SPA fallback
 * (vite preview, and some static servers) answers a missing .md with the app's
 * index.html and status 200, which the church page would otherwise render as
 * the narrative instead of saying "Church not found". GitHub Pages returns a
 * real 404, so this only bites elsewhere — but checking `ok` alone isn't enough.
 */
export function isMarkdown(res: Response): boolean {
  return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')
}
