import { checkDraft, storeLinks, toStoreFields } from "../content"
import { postType } from "../content-types/post"

const sources = {
  images: new Map(),
  targets: new Map([
    ["post_category:sfentry_1", { url: "/c/care", name: "Care", slug: "care" }],
    // Of another kind, which a field of entries never shows.
    ["product:sfentry_2", { url: "/p/shirt", name: "Shirt" }],
  ]),
}

describe("a field that names entries", () => {
  const row = { categories: ["sfentry_2", "sfentry_1"], date: "2027-01-31" }

  it("looks for each as a link does, and leaves out those that are not there", () => {
    expect(storeLinks(postType, row)).toEqual([
      "post_category:sfentry_2",
      "post_category:sfentry_1",
    ])
    expect(toStoreFields(postType, row, sources)).toMatchObject({
      date: "2027-01-31",
      categories: [{ id: "sfentry_1", title: "Care", slug: "care", url: "/c/care" }],
    })
  })

  it("is empty in an answer when the live value is broken", () => {
    for (const categories of [undefined, null, "sfentry_1", [1], ["a", "a"]]) {
      expect(storeLinks(postType, { categories })).toEqual([])
      expect(toStoreFields(postType, { categories }, sources)).toMatchObject({
        categories: [],
      })
    }
  })
})

it("fills every field of a new post", () => {
  const { content } = checkDraft(postType, {
    title: "",
    slug: "",
    fields: {},
    blocks: [],
  })
  expect(content?.fields).toMatchObject({ date: "", categories: [], author: "" })
})
