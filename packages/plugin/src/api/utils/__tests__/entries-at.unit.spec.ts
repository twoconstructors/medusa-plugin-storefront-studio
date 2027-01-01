import { entriesAt } from "../../store/content/redirects/find-redirect"

const textOf = (path: string, paths: Record<string, string>) =>
  entriesAt(path, paths).map(({ type, slug }) => `${type} ${slug}`)

describe("entriesAt", () => {
  const paths = {
    page: "/:slug",
    post: "/blog/:slug",
    post_category: "/blog/categories/:slug",
    product: "/products/:handle",
  }

  it("has every type that could be there, the closest first", () => {
    expect(textOf("/blog/categories/care", paths)).toEqual([
      "post_category care",
      "post categories/care",
      "page blog/categories/care",
    ])
    expect(textOf("/about", paths)).toEqual(["page about"])
    expect(textOf("/products/towel", paths)).toEqual([
      "product towel",
      "page products/towel",
    ])
    expect(textOf("/products/a/b", paths)).toEqual(["page products/a/b"])
  })

  it("has nothing for what no entry can have", () => {
    expect(textOf("/", paths)).toEqual([])
    expect(textOf("/Towel.html", paths)).toEqual([])
  })

  it("follows the option, whatever is around the address", () => {
    const own = { page: "/infos/über.uns/:slug/seite/" }
    expect(textOf("/infos/über.uns/team/seite", own)).toEqual(["page team"])
    expect(textOf("/infos/überXuns/team/seite", own)).toEqual([])
    expect(textOf("/a/b", { page: "/:slug/:slug" })).toEqual([])
    expect(textOf("/a/a", { page: "/:slug/:slug" })).toEqual(["page a"])
  })
})
