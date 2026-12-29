import type { Block, HeroFields } from "medusa-storefront-studio-react"
import type { InLanguage } from "./blocks"

export function Hero({
  fields,
  linkTo,
}: Block<HeroFields> & InLanguage) {
  const { heading, text, image, button_label, button_link } = fields
  return (
    <section className="hero">
      <h1>{heading}</h1>
      {text && <p>{text}</p>}
      {button_label && button_link && (
        <a className="button" href={linkTo(button_link.url)}>
          {button_label}
        </a>
      )}
      {image && (
        <img
          src={image.url}
          alt={image.alt}
          // The browser keeps the place free, so the page does not jump.
          width={image.width ?? undefined}
          height={image.height ?? undefined}
        />
      )}
    </section>
  )
}
