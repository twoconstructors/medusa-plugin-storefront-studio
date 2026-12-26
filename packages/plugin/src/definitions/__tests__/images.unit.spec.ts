import type { StoredContent } from "../content"
import { imageReferences } from "../images"

const content: StoredContent = {
  title: "About",
  slug: "about",
  sales_channel_ids: null,
  fields: { seo_title: "About", seo_image: "image_1" },
  translations: {
    "de-DE": {
      is_enabled: false,
      slug: "",
      title: { value: "Über", original: "About" },
      fields: {
        seo_title: { value: "Über", original: "About" },
        seo_image: { value: "image_2", original: "image_9" },
      },
    },
    "fr-FR": {
      is_enabled: true,
      slug: "",
      fields: {
        // Only removes what is in Medusa.
        seo_image: { value: "", original: "image_9", replaces: "image_9" },
      },
    },
  },
  blocks: [
    {
      id: "sfhero_1",
      type: "hero",
      locales: ["de-DE"],
      fields: { heading: "image_9", image: "image_3" },
      translations: {
        "de-DE": { image: { value: "image_1", original: "image_3" } },
      },
    },
    { type: "hero", locales: null, fields: { heading: "", image: "image_4" } },
    { type: "rich_text", locales: null, fields: { content: "" } },
    { type: "gone", locales: null, fields: { image: "image_9" } },
  ],
}

describe("imageReferences", () => {
  it("finds every image field, with its path and its language", () => {
    expect(imageReferences("page", content)).toEqual([
      { id: "image_1", path: "fields.seo_image", locale: null },
      {
        id: "image_2",
        path: "translations.de-DE.fields.seo_image",
        locale: "de-DE",
      },
      { id: "image_3", path: "blocks.sfhero_1.fields.image", locale: null },
      {
        id: "image_1",
        path: "blocks.sfhero_1.translations.de-DE.image",
        locale: "de-DE",
      },
      { id: "image_4", path: "blocks.1.fields.image", locale: null },
    ])
  })

  it("finds none in empty content, or in the fields of an unknown type", () => {
    expect(
      imageReferences("page", { title: "", slug: "", fields: {}, blocks: [] })
    ).toEqual([])
    expect(
      imageReferences("recipe", { ...content, translations: {}, blocks: [] })
    ).toEqual([])
  })
})
