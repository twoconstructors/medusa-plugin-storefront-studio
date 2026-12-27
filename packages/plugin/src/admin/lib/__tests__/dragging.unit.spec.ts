/// <reference types="jest" />
import { placeInColumn } from "../dragging"

/** Closed ones of 50, one open of 600, with 10 between them. */
const places = [50, 50, 600, 50].reduce<{ top: number; bottom: number }[]>(
  (above, height) => {
    const top = above.length > 0 ? above[above.length - 1].bottom + 10 : 0
    return [...above, { top, bottom: top + height }]
  },
  []
)
const dragged = (from: number, by: number) =>
  placeInColumn(places, from, {
    top: places[from].top + by,
    bottom: places[from].bottom + by,
  })

describe("the place in a column that a drag has reached", () => {
  it("is its own until its edge is past the middle of the next one", () => {
    expect(dragged(0, 0)).toBe(0)
    expect(dragged(0, 35)).toBe(0)
    expect(dragged(0, 36)).toBe(1)
    expect(dragged(1, -35)).toBe(1)
    expect(dragged(1, -36)).toBe(0)
  })

  it("goes past an open one only from its middle", () => {
    expect(dragged(1, 309)).toBe(1)
    expect(dragged(1, 311)).toBe(2)
    expect(dragged(3, -311)).toBe(2)
  })

  it("takes an open one no further than a closed one to get past one", () => {
    expect(dragged(2, 35)).toBe(2)
    expect(dragged(2, 36)).toBe(3)
    expect(dragged(2, -36)).toBe(1)
    expect(dragged(2, -96)).toBe(0)
  })

  it("stays in the list, also before the places are known", () => {
    expect(dragged(0, 5_000)).toBe(3)
    expect(dragged(3, -5_000)).toBe(0)
    expect(placeInColumn([], 1, { top: 0, bottom: 10 })).toBe(1)
  })
})
