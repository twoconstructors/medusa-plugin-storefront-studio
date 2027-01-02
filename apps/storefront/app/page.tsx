import { LivePage, livePageMetadata } from "../components/live-page"

// Asks Medusa for each request, so that a build needs no store.
export const dynamic = "force-dynamic"

export const generateMetadata = () => livePageMetadata([])

export default function Homepage() {
  return <LivePage parts={[]} query={{}} />
}
