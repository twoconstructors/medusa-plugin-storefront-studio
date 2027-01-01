import { blogMetadata, BlogPage } from "../../components/blog-page"

export const generateMetadata = () => blogMetadata({ locale: "" })

export default async function Blog({ searchParams }: PageProps<"/blog">) {
  return <BlogPage locale="" page={(await searchParams).page} />
}
