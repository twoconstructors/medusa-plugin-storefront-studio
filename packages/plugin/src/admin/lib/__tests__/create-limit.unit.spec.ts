/// <reference types="jest" />
import { createLimit } from "../create-limit"

describe("createLimit", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("allows so many within the period, and more when they are over", () => {
    const isAllowed = createLimit(2, 1_000)
    expect(isAllowed()).toBe(true)
    jest.advanceTimersByTime(600)
    expect(isAllowed()).toBe(true)
    expect(isAllowed()).toBe(false)

    // The first is over, and what was not allowed does not count.
    jest.advanceTimersByTime(400)
    expect(isAllowed()).toBe(true)
    expect(isAllowed()).toBe(false)
  })
})
