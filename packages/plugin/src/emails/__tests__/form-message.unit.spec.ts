import { formMessageEmail } from "../form-message"

const message = {
  id: "sfmessage_1",
  name: "Ilze <b>Kalniņa</b>",
  email: "ilze?bcc=x&y@example.com",
  message: 'Is <script>alert("1")</script> & \'blue\' there?\n\nThanks',
  entry_id: "sfentry_1",
  entry_type: "page",
  entry_title: "Contact <us>",
  block_id: "sfcontact_1",
  locale: "de-DE",
  sales_channel_id: null,
  created_at: "2026-12-29T10:00:00.000Z",
}

describe("formMessageEmail", () => {
  it("has the message as it was written in the plain text", () => {
    const { subject, text } = formMessageEmail(message)
    expect(subject).toBe("New message: Contact <us>")
    expect(text).toBe(
      `${message.message}\n\nName: ${message.name}\nEmail: ${message.email}\nSent from: Contact <us> (de-DE)\n`
    )
  })

  it("lets nothing of it work as HTML, or as a part of the link", () => {
    const { html } = formMessageEmail(message)
    expect(html.match(/<[^>]*>/g)).toEqual([
      '<p style="white-space: pre-wrap">',
      "</p>",
      "<p>",
      "<br>",
      '<a href="mailto:ilze%3Fbcc%3Dx%26y@example.com">',
      "</a>",
      "<br>",
      "</p>",
    ])
    expect(html).toContain(
      "Is &lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt; &amp; &#39;blue&#39; there?"
    )
  })

  it("names no language for the original", () => {
    expect(formMessageEmail({ ...message, locale: null }).text).toContain(
      "Sent from: Contact <us>\n"
    )
  })
})
