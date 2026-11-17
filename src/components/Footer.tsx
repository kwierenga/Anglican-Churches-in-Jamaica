import { to } from '../lib/router'
import FooterView from './FooterView'

/** The live footer: FooterView with the router's link builder. */
export default function Footer() {
  return <FooterView href={to} />
}
