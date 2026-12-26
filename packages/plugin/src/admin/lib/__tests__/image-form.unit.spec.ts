import { changesOf, fileSize, hasChanges, type ImageTexts } from "../image-form"

const image: ImageTexts = {
  name: "shirt.jpg",
  alt: "Linen shirt",
  translations: { "de-DE": "Leinenhemd", "lv-LV": "" },
}

describe("changesOf", () => {
  it("has only what was changed in the original", () => {
    expect(changesOf(image, {}, undefined)).toEqual({})
    expect(
      changesOf(image, { name: "shirt.jpg", alt: "Shirt" }, undefined)
    ).toEqual({ alt: "Shirt" })
    expect(changesOf(image, { name: "a.jpg", alt: "" }, undefined)).toEqual({
      name: "a.jpg",
      alt: "",
    })
  })

  it("has only the language that was translated", () => {
    expect(changesOf(image, { alt: "Leinenhemd" }, "de-DE")).toEqual({})
    expect(changesOf(image, { alt: "" }, "de-DE")).toEqual({
      translations: { "de-DE": "" },
    })
    expect(changesOf(image, { alt: "Lina krekls" }, "lv-LV")).toEqual({
      translations: { "lv-LV": "Lina krekls" },
    })
  })

  it("takes a language that the image does not know yet as empty", () => {
    expect(changesOf(image, { alt: "" }, "fr-FR")).toEqual({})
    expect(changesOf(image, { alt: "Chemise" }, "fr-FR")).toEqual({
      translations: { "fr-FR": "Chemise" },
    })
  })
})

describe("hasChanges", () => {
  it("compares in the form in which the server stores a text", () => {
    expect(hasChanges(image, { name: " shirt.jpg " })).toBe(true)
    expect(hasChanges(image, { translations: { "lv-LV": "  " } })).toBe(true)
    expect(hasChanges(image, { alt: "Linen shirt " })).toBe(false)
  })

  it("wants all of them", () => {
    expect(hasChanges(image, { name: "shirt.jpg", alt: "Shirt" })).toBe(false)
    expect(
      hasChanges(image, { translations: { "de-DE": "Hemd" } })
    ).toBe(false)
  })
})

describe("fileSize", () => {
  it.each([
    [68, 68, "bytes"],
    [1023, 1023, "bytes"],
    [1024, 1, "kb"],
    [491_520, 480, "kb"],
    [1024 * 1024 - 1, 1, "mb"],
    [1.26 * 1024 * 1024, 1.3, "mb"],
    [20 * 1024 * 1024, 20, "mb"],
  ])("gives %d bytes as %d %s", (bytes, value, unit) => {
    expect(fileSize(bytes)).toEqual({ value, unit })
  })
})
