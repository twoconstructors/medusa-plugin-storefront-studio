/// <reference types="jest" />
import { readAddress } from "../address-input"

describe("readAddress", () => {
  it.each([
    ["typed at the end", "/about-", 7, "about", "about-", 7],
    ["typed in the middle", "/abXout", 4, "about", "abXout", 4],
    ["typed before the slash", "n/about", 1, "about", "nabout", 2],
    ["pasted before the slash", "/new-/about", 5, "about", "new-about", 5],
    ["a second slash before it", "//about", 1, "about", "about", 1],
    ["the first letter", "a", 1, "", "a", 2],
    ["all of it replaced", "/team", 5, "about", "team", 5],
    ["all of it replaced, without a slash", "team", 4, "about", "team", 5],
    ["only the slash deleted", "about", 0, "about", "about", 1],
    ["emptied", "", 0, "about", "", 1],
    // Not at its start, so it is part of the address, which is then refused.
    ["a slash after the first one", "//about", 2, "about", "/about", 2],
  ])("reads what is %s", (_name, text, caret, before, slug, newCaret) => {
    expect(readAddress(text, caret, before)).toEqual({ slug, caret: newCaret })
  })
})
