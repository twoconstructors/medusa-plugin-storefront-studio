/** When the example storefront asks Medusa again for content that it has cached. */
const { cachedClient } = require("../../../../storefront/lib/medusa.ts")

const HOUR = 60 * 60 * 1000

const ask = () => cachedClient().fetch("/store/content/home")

describe("cachedClient", () => {
  /** The `Date` of the next answers. `null` for one without it. */
  let sentAt: string | null
  let asked: jest.SpyInstance

  beforeEach(() => {
    process.env.MEDUSA_URL = "http://medusa.example.com"
    process.env.MEDUSA_PUBLISHABLE_KEY = "pk_test"
    process.env.REVALIDATE_SECRET = "secret"
    sentAt = new Date().toUTCString()
    asked = jest
      .spyOn(global, "fetch")
      .mockImplementation(
        async () => new Response("{}", { headers: sentAt ? { date: sentAt } : {} })
      )
  })
  afterEach(() => {
    delete process.env.REVALIDATE_SECRET
    jest.restoreAllMocks()
  })

  const optionsOf = (call: number) => asked.mock.calls[call][1]

  it("lets Next.js keep the answer for an hour", async () => {
    expect(await ask()).toEqual({})
    expect(asked).toHaveBeenCalledTimes(1)
    expect(String(asked.mock.calls[0][0])).toBe(
      "http://medusa.example.com/store/content/home"
    )
    const { headers, next, cache } = optionsOf(0)
    expect(headers.get("x-publishable-api-key")).toBe("pk_test")
    expect(next).toEqual({ tags: ["content"], revalidate: 3600 })
    expect(cache).toBeUndefined()
  })

  it("asks again sooner for what is kept for a shorter time", async () => {
    sentAt = new Date(Date.now() - 65_000).toUTCString()
    await cachedClient(60).fetch("/store/locales")
    expect(optionsOf(0).next.revalidate).toBe(60)
    expect(asked).toHaveBeenCalledTimes(2)
  })

  it.each([undefined, ""])("caches nothing with the secret %j", async (secret) => {
    if (secret === undefined) {
      delete process.env.REVALIDATE_SECRET
    } else {
      process.env.REVALIDATE_SECRET = secret
    }
    expect(await ask()).toEqual({})
    expect(asked).toHaveBeenCalledTimes(1)
    expect(optionsOf(0)).toMatchObject({ cache: "no-store" })
    expect(optionsOf(0)).not.toHaveProperty("next")
  })

  it("asks again when the copy is older than an hour", async () => {
    sentAt = new Date(Date.now() - HOUR - 5_000).toUTCString()
    expect(await ask()).toEqual({})
    expect(asked).toHaveBeenCalledTimes(2)
    expect(optionsOf(1)).toMatchObject({ cache: "no-store" })
  })

  it.each([new Date(Date.now() - HOUR + 60_000).toUTCString(), null])(
    "uses a copy that is sent at %s",
    async (date) => {
      sentAt = date
      expect(await ask()).toEqual({})
      expect(asked).toHaveBeenCalledTimes(1)
    }
  )
})
