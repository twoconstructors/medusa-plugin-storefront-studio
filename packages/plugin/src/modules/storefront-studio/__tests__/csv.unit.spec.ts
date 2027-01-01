import { parseCsv } from "../csv"

const cells = (text: string) => parseCsv(text).map(({ cells }) => cells)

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
})
