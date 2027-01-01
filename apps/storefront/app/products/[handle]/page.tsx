import { ProductPage, productMetadata } from "../../../components/product-page"

type Props = PageProps<"/products/[handle]">

const productOf = async ({ params }: Props) => ({
  handle: (await params).handle,
  locale: "",
})

export const generateMetadata = async (props: Props) =>
  productMetadata(await productOf(props))

export default async function Product(props: Props) {
  return (
    <ProductPage
      {...await productOf(props)}
      query={await props.searchParams}
    />
  )
}
