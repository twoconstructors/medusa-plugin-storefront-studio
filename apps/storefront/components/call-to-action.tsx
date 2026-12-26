import type { Block, CallToActionFields } from "medusa-storefront-studio-react"

export function CallToAction({ fields }: Block<CallToActionFields>) {
  const { heading, text, button_label, button_link } = fields
  return (
    <section className="call-to-action">
      <h2>{heading}</h2>
      {text && <p>{text}</p>}
      {button_label && button_link && (
        <a className="button" href={button_link.url}>
          {button_label}
        </a>
      )}
    </section>
  )
}
