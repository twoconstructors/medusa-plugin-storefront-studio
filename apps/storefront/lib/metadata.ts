import type { Metadata } from "next"
import type { Page } from "./content"

export function metadataOf(page: Page | null): Metadata {
  if (!page) {
    return {}
  }
  const { seo_title, seo_description, hide_from_search } = page.fields
  return {
    title: seo_title || page.title,
    description: seo_description || undefined,
    robots: hide_from_search ? { index: false } : undefined,
  }
}
