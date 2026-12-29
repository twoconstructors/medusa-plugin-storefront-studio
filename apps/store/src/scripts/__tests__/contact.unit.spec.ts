/**
 * The links that the example storefront makes of the contact details in the site
 * settings. Here, because that app has no unit tests of its own.
 */
const {
  mailLink,
  phoneLink,
} = require("../../../../storefront/lib/contact.ts")

describe("The link of an email address", () => {
  it.each([
    ["hello@example.com", "mailto:hello@example.com"],
    [" hello@example.com ", "mailto:hello@example.com"],
    ["a+b@example.com", "mailto:a%2Bb@example.com"],
    ["a?bcc=x&b@example.com", "mailto:a%3Fbcc%3Dx%26b@example.com"],
    ["info@bücher.example", "mailto:info@b%C3%BCcher.example"],
  ])("encodes %s", (email, link) => {
    expect(mailLink(email)).toBe(link)
  })

  it.each([
    "",
    "hello",
    "Write to a@example.com",
    "a@example.com?bcc=x",
    "a@example.com&bcc=x",
    "a@example.com,b",
    "a@example.com;b",
    "b,a@example.com",
    "b;a@example.com",
    "a@example.com,b@example.com",
    "mailto:a@example.com",
    "<a@example.com>",
    "a@example.com\nbcc:b",
  ])("is not there for %j", (email) => {
    expect(mailLink(email)).toBeNull()
  })
})

describe("The link of a phone number", () => {
  it.each([
    ["112", "tel:112"],
    ["+44 20 7946-0000", "tel:+442079460000"],
    // The zero is left out only after the code of a country.
    ["+44 (0)20 7946 0000", "tel:+442079460000"],
    ["(+49) (0)30 123456", "tel:+4930123456"],
    ["0049 (0)30 123456", "tel:004930123456"],
    ["00 49 (0) 30 123456", "tel:004930123456"],
    ["(0)20 7946 0000", "tel:02079460000"],
    ["(020) 7946 0000", "tel:02079460000"],
  ])("has the digits of %s", (phone, link) => {
    expect(phoneLink(phone)).toBe(link)
  })

  it.each(["", "+", "*21*123#", "123 ext. 4", "1+2", "1".repeat(41)])(
    "is not there for %j",
    (phone) => {
      expect(phoneLink(phone)).toBeNull()
    }
  )

  it("is quick to refuse a very long text", () => {
    const started = performance.now()
    expect(phoneLink("+".repeat(200_000))).toBeNull()
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
