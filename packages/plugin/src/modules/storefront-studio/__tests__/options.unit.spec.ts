import { parseOptions } from "../options"

const latvian = { code: "lv-LV", name: "Latvian (Latvia)" }

describe("parseOptions", () => {
  it("needs none", () => {
    const none = { defaultLocale: null, extraLocales: [] }
    expect(parseOptions()).toEqual(none)
    expect(parseOptions({ defaultLocale: null, extraLocales: null })).toEqual(
      none
    )
  })

  it("returns codes in Medusa's form, without the keys that Medusa adds", () => {
    expect(
      parseOptions({
        defaultLocale: "en-us",
        extraLocales: [{ code: "LV-lv", name: " Latvian (Latvia) " }],
        database: {},
      })
    ).toEqual({ defaultLocale: "en-US", extraLocales: [latvian] })
  })

  it.each([
    ["defaultLocale", { defaultLocale: "" }],
    ["defaultLocale", { defaultLocale: 5 }],
    ["defaultLocale", { defaultLocale: "en_US" }],
    ["defaultLocale", { defaultLocale: "original" }],
    ["extraLocales", { extraLocales: latvian }],
    ["extraLocales[0]", { extraLocales: ["lv-LV"] }],
    ["extraLocales[0].code", { extraLocales: [{ name: "Latvian" }] }],
    ["extraLocales[1].name", { extraLocales: [latvian, { code: "et-EE" }] }],
    ["extraLocales[0].name", { extraLocales: [{ code: "lv", name: " " }] }],
    [
      "extraLocales[1].code",
      { extraLocales: [latvian, { code: "lv-lv", name: "Again" }] },
    ],
  ])("names %s when it is malformed: %j", (name, options) => {
    expect(() => parseOptions(options)).toThrow(`The option "${name}" of`)
  })
})
