import { shopsMetadata, ShopsPage } from "../../../components/shop-page"
import { visitorLocale } from "../../../lib/languages"

export const generateMetadata = async () =>
  shopsMetadata(await visitorLocale())

export default async function Shops() {
  return <ShopsPage locale={await visitorLocale()} />
}
