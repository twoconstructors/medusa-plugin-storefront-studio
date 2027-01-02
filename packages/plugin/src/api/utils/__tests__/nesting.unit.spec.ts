import { isNestedTooDeeply } from "../nesting"

const nested = (levels: number, wrap: (inner: unknown) => unknown): unknown => {
  let value: unknown = "text"
  for (let level = 0; level < levels; level++) {
    value = wrap(value)
  }
  return value
}

describe("isNestedTooDeeply", () => {
  it.each([
    ["lists", (inner: unknown) => [inner]],
    ["objects", (inner: unknown) => ({ inner })],
  ])("allows 32 levels of %s, and refuses any more", (_name, wrap) => {
    expect(isNestedTooDeeply(nested(32, wrap))).toBe(false)
    expect(isNestedTooDeeply(nested(33, wrap))).toBe(true)
    expect(isNestedTooDeeply(nested(200_000, wrap))).toBe(true)
  })

  it("finds the one deep value among others", () => {
    const deep = nested(40, (inner) => [inner])
    expect(isNestedTooDeeply({ a: 1, b: [{}, null, { c: deep }], d: [] })).toBe(
      true
    )
  })

  it("does not mind how wide a body is", () => {
    const blocks = Array.from({ length: 200_000 }, () => ({ fields: {} }))
    expect(isNestedTooDeeply({ blocks })).toBe(false)
  })

  it("allows what has no levels", () => {
    for (const body of [undefined, null, "text", 1, {}, []]) {
      expect(isNestedTooDeeply(body)).toBe(false)
    }
  })
})
