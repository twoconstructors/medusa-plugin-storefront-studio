import { blogMetadata, BlogPage } from "../../components/blog-page"

// Asks Medusa for each request, so that a build needs no store.
export const dynamic = "force-dynamic"

export const generateMetadata = () => blogMetadata({ locale: "" })

export default async function Blog({ searchParams }: PageProps<"/blog">) {
  return <BlogPage locale="" page={(await searchParams).page} />
}
