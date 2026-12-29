import { notFound } from "next/navigation"
import { PageContent } from "../components/page-content"
import { getHomepage, getSettings } from "../lib/content"
import { pageMetadata } from "../lib/metadata"

// Asks Medusa for each request, so that a build needs no store.
export const dynamic = "force-dynamic"

export async function generateMetadata() {
  return pageMetadata(
    ...(await Promise.all([getHomepage(), getSettings("")]))
  )
}

export default async function Homepage() {
  const page = await getHomepage()
  if (!page) {
    notFound()
  }
  return <PageContent page={page} />
}
