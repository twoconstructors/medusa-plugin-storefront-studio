import type { Block, Image } from "medusa-storefront-studio-react"

/** The fields that the store gave this block in its Medusa config. */
export type TestimonialFields = {
  quote: string
  author: string
  photo: Image | null
}

export function Testimonial({ fields }: Block<TestimonialFields>) {
  const { quote, author, photo } = fields
  return (
    <figure className="testimonial">
      <blockquote>{quote}</blockquote>
      {(photo || author) && (
        <figcaption>
          {photo && (
            <img
              src={photo.url}
              alt={photo.alt}
              // The browser keeps the place free, so the page does not jump.
              width={photo.width ?? undefined}
              height={photo.height ?? undefined}
            />
          )}
          {author}
        </figcaption>
      )}
    </figure>
  )
}
