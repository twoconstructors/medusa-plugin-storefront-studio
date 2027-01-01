import { parseCsv } from "../csv"

const cells = (text: string) => parseCsv(text)!.map(({ cells }) => cells)

describe("parseCsv", () => {
  it.each([
    ["commas", "a,b\n/a;x,/b"],
    ["semicolons", "a;b\n/a,x;/b"],
    ["tabs", "a\tb\n/a,;x\t/b"],
  ])("reads cells between %s", (_, text) => {
    expect(cells(text)[1]).toHaveLength(2)
  })

  it("reads quotes, new lines in them, and two quotes for one", () => {
    expect(cells('"/a,b","say ""hi""\nthere"\r\n/c, d ')).toEqual([
      ["/a,b", 'say "hi"\nthere'],
      ["/c", " d "],
    ])
  })

  it("has the line on which a row starts, and leaves out empty rows", () => {
    expect(parseCsv('\ufeff/a,/b\r\n\r\n,\n"/c\n",/d\r/e,/f\n')).toEqual([
      { line: 1, cells: ["/a", "/b"] },
      { line: 4, cells: ["/c\n", "/d"] },
      { line: 6, cells: ["/e", "/f"] },
    ])
    expect(parseCsv("")).toEqual([])
  })

  it("takes the separator that gives addresses, and not one inside them", () => {
    expect(parseCsv("/search?q=a,b;/c")).toEqual([
      { line: 1, cells: ["/search?q=a,b", "/c"] },
    ])
  })

  it("gives nothing when a quote is never closed", () => {
    expect(parseCsv('/a,/b\n"/c,/d\n/e,/f')).toBeNull()
  })
})
