import { planImport, summaryOf } from "../redirect-import"
import { parseAddress, wholeAddress, type StoredRedirect } from "../redirects"

/** `/a?x=1 -> /b`, for all channels or one, as `/a -> /b @web`. */
const redirect = (text: string) => {
  const [way = "", channel = null] = text.split(" @")
  const [from, url] = way.split(" -> ")
  return {
    ...parseAddress(from!)!,
    reference: null,
    reference_id: null,
    url: url!,
    sales_channel_id: channel,
  }
}

const plan = (file: string[], before: string[] = []) => {
  let count = 0
  const planned = planImport(
    file.map((text, index) => ({ ...redirect(text), line: index + 1 })),
    before.map((text, index) => ({ ...redirect(text), id: `old${index + 1}` })),
    [],
    () => `new${++count}`
  )
  const textOf = (row: StoredRedirect) => `${wholeAddress(row)} -> ${row.url}`
  return {
    created: planned.created.map(textOf),
    updated: planned.updated.map((row) => `${row.id} ${textOf(row)}`),
    unchanged: planned.unchanged,
    left_out: summaryOf(planned, []).left_out.map(
      ({ line, code, with_line }) => `${line} ${code} ${with_line}`
    ),
  }
}

describe("planImport", () => {
  it("adds, changes, and leaves what is the same", () => {
    expect(
      plan(
        ["/a/ -> /b", "/c -> /new", "/c -> /d @web", "/e?y&x -> /f"],
        ["/c -> /d", "/e?x&y -> /f"]
      )
    ).toEqual({
      created: ["/a -> /b", "/c -> /d"],
      updated: ["old1 /c -> /new"],
      unchanged: 1,
      left_out: [],
    })
  })

  it("leaves out an address that a line before it has", () => {
    expect(plan(["/a -> /b", "/c -> /d", "/a/ -> /e"])).toMatchObject({
      created: ["/a -> /b", "/c -> /d"],
      left_out: ["3 repeated 1"],
    })
  })

  it("leaves out only the line that closes a circle, and names the other", () => {
    expect(plan(["/x -> /y", "/a -> /b", "/b -> /c", "/c -> /a"])).toMatchObject(
      {
        created: ["/x -> /y", "/a -> /b", "/b -> /c"],
        left_out: ["4 circle 2"],
      }
    )
    expect(plan(["/a -> /a/?utm=1"]).left_out).toEqual(["1 leads_to_itself null"])
    expect(plan(["/a -> /b"], ["/b -> /a"])).toMatchObject({
      created: [],
      left_out: ["1 circle null"],
    })
  })

  it("looks for circles in every channel", () => {
    expect(plan(["/a -> /b", "/b -> /a @web"]).left_out).toEqual(["2 circle 1"])
    expect(plan(["/a -> /b @outlet", "/b -> /a @web"]).left_out).toEqual([])
  })

  it("keeps the old target of a redirect that is left out", () => {
    expect(
      plan(["/a -> /b", "/c -> /a"], ["/a -> /x", "/b -> /a"])
    ).toMatchObject({
      created: ["/c -> /a"],
      updated: [],
      left_out: ["1 circle null"],
    })
  })

  it("takes a line whose circle a later line undoes", () => {
    expect(plan(["/a -> /b", "/b -> /c"], ["/b -> /a"])).toMatchObject({
      created: ["/a -> /b"],
      updated: ["old1 /b -> /c"],
      left_out: [],
    })
  })

  it("is quick for a long way that is written from its end", () => {
    const count = 2000
    const file = Array.from(
      { length: count },
      (_, index) => `/${count - index} -> /${count - index + 1}`
    )
    expect(plan(file).created).toHaveLength(count)
  })
})
