import type { Block, ImageWithTextFields } from "medusa-storefront-studio-react"
import type { InLanguage } from "./blocks"

export function ImageWithText({
  fields,
  linkTo,
}: Block<ImageWithTextFields> & InLanguage) {
  const { image, heading, text, image_side, button_label, button_link } = fields
  return (
    <section className="image-with-text" data-image-side={image_side}>
      {image && (
        <img
          src={image.url}
          alt={image.alt}
          // The browser keeps the place free, so the page does not jump.
          width={image.width ?? undefined}
          height={image.height ?? undefined}
        />
      )}
      <div>
        <h2>{heading}</h2>
        <p>{text}</p>
        {button_label && button_link && (
          <a className="button" href={linkTo(button_link.url)}>
            {button_label}
          </a>
        )}
      </div>
    </section>
  )
}
