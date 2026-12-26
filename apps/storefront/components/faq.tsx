import type { Block, FaqFields } from "medusa-storefront-studio-react"

export function Faq({ fields }: Block<FaqFields>) {
  const { heading, questions } = fields
  return (
    <section className="faq">
      {heading && <h2>{heading}</h2>}
      {questions.map(({ id, fields: { question, answer } }) => (
        <details key={id}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
    </section>
  )
}
