import type { Block, HeroFields } from "medusa-storefront-studio-react"

export function Hero({ fields }: Block<HeroFields>) {
  const { heading, text, button_label, button_link } = fields
  return (
    <section className="hero">
      <h1>{heading}</h1>
      {text && <p>{text}</p>}
      {button_label && button_link && (
        <a className="button" href={button_link.url}>
          {button_label}
        </a>
      )}
    </section>
  )
}
