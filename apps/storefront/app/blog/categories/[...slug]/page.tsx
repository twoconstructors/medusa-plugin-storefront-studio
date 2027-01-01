import {
  categoryMetadata,
  CategoryPage,
} from "../../../../components/blog-page"

type Props = PageProps<"/blog/categories/[...slug]">

const categoryOf = async ({ params }: Props) => ({
  slug: (await params).slug,
  locale: "",
})

export const generateMetadata = async (props: Props) =>
  categoryMetadata(await categoryOf(props))

/** Where the plugin's option `paths` says that a category of posts is. */
export default async function Category(props: Props) {
  return (
    <CategoryPage
      {...await categoryOf(props)}
      query={await props.searchParams}
    />
  )
}
