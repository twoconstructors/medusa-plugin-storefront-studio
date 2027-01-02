import { shopMetadata, ShopPage } from "../../../../components/shop-page"
import { visitorLocale } from "../../../../lib/languages"

type Props = PageProps<"/[locale]/locations/[...slug]">

const shopOf = async ({ params }: Props) => ({
  slug: (await params).slug,
  locale: await visitorLocale(),
})

export const generateMetadata = async (props: Props) =>
  shopMetadata(await shopOf(props))

/** Where the type's `path` in the store's `medusa-config.ts` says that a shop is. */
export default async function Shop(props: Props) {
  return (
    <ShopPage
      {...await shopOf(props)}
      query={await props.searchParams}
    />
  )
}
