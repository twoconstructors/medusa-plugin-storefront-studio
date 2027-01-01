import type { MedusaStoreRequest } from "@medusajs/framework/http"
import type { DraftItem } from "../../../definitions"
import { toPreviewEntry } from "../../store/content/preview/preview-entry"

const DE = "de-DE"

/** Settings have no preview, but they are the only type with a list so far. */
describe("the list of a content type in a preview", () => {
  it("has the version's own translations", async () => {
    const link = (id: string, url: string, german?: string): DraftItem => ({
      id,
      fields: { network: "x", link: url },
      translations: german
        ? { [DE]: { link: { value: german, original: url } } }
        : {},
    })
    const version = {
      id: "sfentry_1",
      type: "settings",
      product_id: null,
    collection_id: null,
    category_id: null,
      published_at: null,
      is_homepage: false,
      content: {
        title: "",
        slug: "",
        sales_channel_ids: null,
        fields: {
          site_name: "Shop",
          social_links: [link("sfsocial_1", "/a", "/a-de"), link("sfsocial_2", "/b")],
        },
        translations: {},
        blocks: [],
      },
    }
    const scope = {
      resolve: () => ({
        getTranslatableFields: async () => ({
          storefront_studio_social_link: ["link"],
        }),
      }),
    } as unknown as MedusaStoreRequest["scope"]
    const languages = { locale: DE, original: null, others: [DE] }

    const { fields } = await toPreviewEntry(scope, version, languages, [])

    expect(fields.social_links).toEqual([
      { id: "sfsocial_1", fields: { network: "x", link: { url: "/a-de" } } },
      { id: "sfsocial_2", fields: { network: "x", link: { url: "/b" } } },
    ])
  })
})
