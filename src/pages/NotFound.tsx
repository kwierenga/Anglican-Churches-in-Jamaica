import { to } from '../lib/router'

/** Unknown routes used to render the homepage silently, at the wrong URL. */
export default function NotFound() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-16">
      <h1 className="font-heading text-3xl font-bold text-crimson mb-4">Page not found</h1>
      <p className="text-gray-600 font-body mb-4">
        There is no page at this address. It may have moved, or the link may be mistyped.
      </p>
      <p className="font-body flex flex-wrap gap-x-4 gap-y-1">
        <a href={to('/')} className="text-crimson hover:underline">Home</a>
        <a href={to('/churches')} className="text-crimson hover:underline">Browse the church directory &rarr;</a>
      </p>
    </main>
  )
}
