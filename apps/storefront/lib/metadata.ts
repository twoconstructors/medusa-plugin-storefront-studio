import type { Metadata } from "next"
import type { Page } from "./content"

export function metadataOf(page: Page | null): Metadata {
  if (!page) {
    return {}
  }
  const { seo_title, seo_description, seo_image, hide_from_search } =
    page.fields
  return {
    title: seo_title || page.title,
    description: seo_description || undefined,
    openGraph: seo_image
      ? {
          images: {
            url: seo_image.url,
            alt: seo_image.alt || undefined,
            width: seo_image.width ?? undefined,
            height: seo_image.height ?? undefined,
          },
        }
      : undefined,
    robots: hide_from_search ? { index: false } : undefined,
  }
}
