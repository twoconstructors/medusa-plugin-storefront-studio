import { readFileSync } from "node:fs"
import { join } from "node:path"
import { installedVersion, isNewer, UpdateCheck } from "../plugin-version"

const START = new Date("2027-01-01T12:00:00Z")
const HOUR = 60 * 60 * 1000

describe("installedVersion", () => {
  it("is that of the plugin's own package", () => {
    const file = join(__dirname, "../../../../../package.json")
    expect(installedVersion()).toBe(
      JSON.parse(readFileSync(file, "utf8")).version
    )
  })
})

describe("isNewer", () => {
  it.each([
    ["0.4.0", "0.3.0"],
    ["0.3.1", "0.3.0"],
    ["1.0.0", "0.99.99"],
    ["0.10.0", "0.9.0"],
    ["0.3.0", "0.3.0-beta.1"],
    ["0.4.0", "0.3.0+a1b2c3"],
  ])("says that %s comes after %s, and not before it", (newer, older) => {
    expect(isNewer(newer, older)).toBe(true)
    expect(isNewer(older, newer)).toBe(false)
  })

  it.each([
    ["0.3.0", "0.3.0"],
    ["latest", "0.3.0"],
    ["0.4.0", "workspace:*"],
  ])("does not say it of %s and %s", (version, other) => {
    expect(isNewer(version, other)).toBe(false)
  })
})

describe("UpdateCheck", () => {
  let npm: jest.SpyInstance
  const answers = (body: unknown, status = 200) =>
    npm.mockImplementation(async () => Response.json(body, { status }))

  beforeEach(() => {
    jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] })
    npm = jest.spyOn(global, "fetch")
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it("asks once a day, and sends only the name of the package", async () => {
    answers({ version: "0.4.0" })
    const check = new UpdateCheck()
    expect(npm).not.toHaveBeenCalled()

    const first = { version: "0.4.0", checkedAt: START }
    expect(await Promise.all([check.latest(), check.latest()])).toEqual([
      first,
      first,
    ])
    answers({ version: "0.5.0" })
    jest.setSystemTime(START.getTime() + 24 * HOUR - 1)
    expect(await check.latest()).toEqual(first)
    expect(npm.mock.calls).toEqual([
      [
        "https://registry.npmjs.org/medusa-plugin-storefront-studio/latest",
        { signal: expect.any(AbortSignal) },
      ],
    ])

    jest.setSystemTime(START.getTime() + 24 * HOUR)
    expect(await check.latest()).toMatchObject({ version: "0.5.0" })
    expect(npm).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["an error", () => answers({ error: "Not found" }, 404)],
    ["no version", () => answers({ version: 4 })],
    ["something else than a version", () => answers({ version: "<b>1</b>" })],
    ["no object", () => answers(null)],
    ["no JSON", () => npm.mockImplementation(async () => new Response("<html>"))],
    [
      "nothing",
      () => npm.mockImplementation(() => Promise.reject(new TypeError("fetch failed"))),
    ],
  ])("has no answer after %s, and asks again a day later", async (_, fail) => {
    fail()
    const check = new UpdateCheck()
    expect(await check.latest()).toBeNull()
    jest.setSystemTime(START.getTime() + 23 * HOUR)
    expect(await check.latest()).toBeNull()
    expect(npm).toHaveBeenCalledTimes(1)

    const next = new Date(START.getTime() + 25 * HOUR)
    jest.setSystemTime(next)
    answers({ version: "0.4.0" })
    expect(await check.latest()).toEqual({ version: "0.4.0", checkedAt: next })

    // What it said stays, with its time.
    jest.setSystemTime(next.getTime() + 25 * HOUR)
    fail()
    expect(await check.latest()).toEqual({ version: "0.4.0", checkedAt: next })
    expect(npm).toHaveBeenCalledTimes(3)
  })
})
