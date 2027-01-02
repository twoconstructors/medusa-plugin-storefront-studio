import { listQuery } from "../use-list-query"

type Options = Parameters<typeof listQuery>[0]

const OPTIONS: Options = {
  filters: [
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { value: "draft", label: "Draft" },
        { value: "published", label: "Published" },
      ],
    },
    { key: "sales_channel_id", label: "Channel", type: "select" },
  ],
  orders: [
    { key: "title", label: "Title" },
    { key: "created_at", label: "Created" },
  ],
  defaultOrder: "-created_at",
}

/** An address, and the list that it stands for. */
const open = (address: string, options: Partial<Options> = {}) => {
  let params = new URLSearchParams(address)
  const list = () =>
    listQuery(
      { ...OPTIONS, ...options },
      {
        params,
        latest: () => new URLSearchParams(params),
        set: (next) => {
          params = next
        },
      }
    )
  return { list, address: () => params.toString() }
}

describe("listQuery", () => {
  it("has the first page in the usual order without an address", () => {
    const { request, ...list } = open("").list()
    expect(list).toMatchObject({
      search: "",
      active: [],
      order: "-created_at",
      pageIndex: 0,
      isNarrowed: false,
      isReady: true,
    })
    expect(request).toMatchObject({ order: "-created_at", offset: 0, limit: 20 })
    expect(request.q).toBeUndefined()
  })

  it("reads the search, the filters, the order and the page", () => {
    const list = open("q=+linen+&status=draft&order=title&offset=40").list()
    expect(list).toMatchObject({ order: "title", pageIndex: 2, isNarrowed: true })
    expect(list.active.map(({ value }) => value)).toEqual(["draft"])
    expect(list.request).toMatchObject({
      q: "linen",
      order: "title",
      offset: 40,
    })
  })

  it("leaves out what an address has made up", () => {
    const list = open("status=gone&nothing=1&order=-price&offset=-3").list()
    expect(list).toMatchObject({
      active: [],
      order: "-created_at",
      pageIndex: 0,
      isNarrowed: false,
    })
    expect(open("offset=1e99").list().pageIndex).toBe(0)
    expect(open("offset=x").list().pageIndex).toBe(0)
    // Between two pages.
    expect(open("offset=25").list().request.offset).toBe(20)
  })

  it("waits for the options of a filter in the address", () => {
    const list = open("sales_channel_id=sc_1").list()
    expect(list).toMatchObject({
      isReady: false,
      waitsFor: ["sales_channel_id"],
    })
  })

  it("starts at the first page after a change, and drops what is empty", () => {
    const { list, address } = open("status=draft&offset=40")
    list().setSearch("linen")
    expect(address()).toBe("status=draft&q=linen")
    list().setFilter(OPTIONS.filters[0], () => "")
    list().setOrder(() => "title")
    expect(address()).toBe("q=linen&order=title")
    list().setOrder(() => "-created_at")
    list().clearFilters()
    expect(address()).toBe("q=linen")
  })

  it("turns a page only of the list that is shown", () => {
    const { list, address } = open("")
    const shown = list()
    shown.goToPage(2)
    expect(address()).toBe("offset=40")
    shown.goToPage(3)
    expect(address()).toBe("offset=40")
    list().goToPage(0)
    expect(address()).toBe("")
  })
})
