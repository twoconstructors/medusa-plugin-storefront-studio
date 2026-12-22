import { parseLink } from "../links"

describe("parseLink", () => {
  it.each([
    "https://example.com",
    "http://example.com/a?b=c#d",
    "HTTPS://example.com",
    "/",
    "/contact",
    "/a//b?next=//c",
    "mailto:shop@example.com",
    "tel:+371 20 000 000",
  ])("accepts %j", (link) => {
    expect(parseLink(link)).toBe(link)
  })

  it("removes spaces around the link", () => {
    expect(parseLink("  /contact ")).toBe("/contact")
  })

  it.each([
    "",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "ftp://example.com",
    "//host",
    "///host",
    "/\\host",
    "/\t/host",
    "\\\\host",
    "https:/host",
    "https:///host",
    "https://",
    "https://exa mple.com",
    "mailto:",
    "tel:",
    "contact",
    "example.com",
    "#top",
  ])("refuses %j", (link) => {
    expect(parseLink(link)).toBeNull()
  })
})
