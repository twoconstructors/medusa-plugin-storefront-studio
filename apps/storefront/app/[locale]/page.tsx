import { LivePage, livePageMetadata } from "../../components/live-page"
import { visitorLocale } from "../../lib/languages"

export const generateMetadata = async () =>
  livePageMetadata({ slug: "", locale: await visitorLocale() })

export default async function Homepage() {
  return <LivePage slug="" locale={await visitorLocale()} query={{}} />
}
