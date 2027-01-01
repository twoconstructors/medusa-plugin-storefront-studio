import { shopsMetadata, ShopsPage } from "../../components/shop-page"

// Asks Medusa for each request, so that a build needs no store.
export const dynamic = "force-dynamic"

export const generateMetadata = () => shopsMetadata("")

export default function Shops() {
  return <ShopsPage locale="" />
}
