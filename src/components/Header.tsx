import { useRoute, to } from '../lib/router'
import HeaderView from './HeaderView'
import HeaderSearch from './HeaderSearch'

/** The live header: HeaderView wired to the router and the search box. */
export default function Header() {
  const route = useRoute()
  return (
    <HeaderView
      route={route}
      href={to}
      search={<HeaderSearch />}
      searchMobile={<HeaderSearch fullWidth />}
    />
  )
}
