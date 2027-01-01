import { shopsMetadata, ShopsPage } from "../../../components/shop-page"
import { languageAt } from "../../../lib/languages"

type Props = PageProps<"/[language]/locations">

const localeOf = async ({ params }: Props) =>
  languageAt((await params).language)

export const generateMetadata = async (props: Props) =>
  shopsMetadata(await localeOf(props))

/** The shops in a language, such as `/lv/locations`. */
export default async function Shops(props: Props) {
  return <ShopsPage locale={await localeOf(props)} />
}
