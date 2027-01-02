/** @jest-environment ./jest.browser.js */
import { FetchError } from "@medusajs/js-sdk"
import { renderHook } from "@testing-library/react"
import type * as Request from "../request"
import { entryKeys, touched } from "../query-keys"

Object.assign(globalThis, {
  __BACKEND_URL__: "/",
  __AUTH_TYPE__: "session",
  __JWT_TOKEN_STORAGE_KEY__: "",
})
const {
  CURRENT,
  deleteForSure,
  inTime,
  LISTED,
  NAMED,
  OPENED,
  readAll,
  SETTLED,
  useLastError,
} = require("../request") as typeof Request

const refusal = (status: number) => new FetchError("No", "No", status)

describe("inTime", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("gives the answer, and leaves no timer behind", async () => {
    await expect(inTime(Promise.resolve(1))).resolves.toBe(1)
    await expect(inTime(Promise.reject(refusal(400)))).rejects.toThrow("No")
    expect(jest.getTimerCount()).toBe(0)
  })

  it("gives up once the answer is late", async () => {
    const late = inTime(new Promise(() => {}), 1000).catch((error) => error)
    await jest.advanceTimersByTimeAsync(1000)
    expect(await late).toMatchObject({ name: "TimeoutError" })
  })
})

describe("readAll", () => {
  it("reads page after page", async () => {
    const all = [1, 2, 3, 4, 5]
    const read = jest.fn((offset: number) =>
      Promise.resolve({ rows: all.slice(offset, offset + 2), count: 5 })
    )
    expect(await readAll(read)).toEqual(all)
    expect(read.mock.calls).toEqual([[0], [2], [4]])
  })

  it("ends when rows went away meanwhile", async () => {
    const pages = [[1, 2], []]
    const rows = await readAll(() =>
      Promise.resolve({ rows: pages.shift() ?? [], count: 5 })
    )
    expect(rows).toEqual([1, 2])
  })
})

describe("deleteForSure", () => {
  const isThere = () => Promise.resolve({})
  const isNotThere = () => Promise.reject(refusal(404))
  const lost = new TypeError("lost")

  it("takes one that was gone before for deleted", async () => {
    const read = jest.fn(isThere)
    await deleteForSure(isNotThere, read)
    expect(read).not.toHaveBeenCalled()
  })

  it("looks whether it is gone when the answer was lost", async () => {
    const remove = () => Promise.reject(lost)
    await deleteForSure(remove, isNotThere)
    await expect(deleteForSure(remove, isThere)).rejects.toBe(lost)
    // Nobody can tell.
    await expect(deleteForSure(remove, remove)).rejects.toBe(lost)
  })

  it("keeps a refusal, and does not ask again", async () => {
    const read = jest.fn(isNotThere)
    const refused = refusal(400)
    await expect(
      deleteForSure(() => Promise.reject(refused), read)
    ).rejects.toBe(refused)
    expect(read).not.toHaveBeenCalled()
  })
})

describe("the presets", () => {
  it.each(Object.entries({ SETTLED, CURRENT, LISTED, OPENED, NAMED }))(
    "%s tries once more without an answer, and not after a refusal",
    (_, { networkMode, retry }) => {
      expect(networkMode).toBe("always")
      expect(retry(0, new TypeError("lost"))).toBe(true)
      expect(retry(1, new TypeError("lost"))).toBe(false)
      expect(retry(0, refusal(404))).toBe(false)
      expect(retry(0, refusal(502))).toBe(true)
    }
  )
})

describe("touched", () => {
  const startsWith = (key: readonly unknown[], start: readonly unknown[]) =>
    start.every((part, index) => part === key[index])

  it("never has the draft that an editor has opened", () => {
    const opened = entryKeys.detail("page", "sfentry_1")
    for (const [change, keys] of Object.entries(touched)) {
      expect([change, keys.filter((key) => startsWith(opened, key))]).toEqual([
        change,
        [],
      ])
    }
  })

  it("has the lists of every change of a draft", () => {
    const list = entryKeys.list({ type: "page", offset: 0 })
    for (const keys of [touched.drafts, touched.content, touched.menus]) {
      expect(keys.some((key) => startsWith(list, key))).toBe(true)
    }
  })
})

describe("useLastError", () => {
  type Query = { error: Error | null; isPending: boolean; of?: string }
  const lastErrors = (first: Query) =>
    renderHook(({ of, ...query }: Query) => useLastError(query, of), {
      initialProps: first,
    })
  const error = new Error("lost")

  it("keeps the error while it tries again", () => {
    const { result, rerender } = lastErrors({ error: null, isPending: true })
    expect(result.current).toBeNull()
    rerender({ error, isPending: false })
    expect(result.current).toBe(error)
    rerender({ error: null, isPending: true })
    expect(result.current).toBe(error)
    rerender({ error: null, isPending: false })
    expect(result.current).toBeNull()
  })

  it("does not keep that of something else", () => {
    const { result, rerender } = lastErrors({ error, isPending: false, of: "a" })
    rerender({ error: null, isPending: true, of: "b" })
    expect(result.current).toBeNull()
  })
})
