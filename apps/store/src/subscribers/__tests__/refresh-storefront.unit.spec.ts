import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import refreshStorefront from "../refresh-storefront"

const refresh = () =>
  refreshStorefront({
    event: { name: "storefront_studio.entry.published", data: {} },
  } as Parameters<typeof refreshStorefront>[0])

describe("refreshStorefront", () => {
  const { STOREFRONT_URL, REVALIDATE_SECRET } = process.env
  let storefront: Server
  let answer: RequestListener
  let asked: string[]

  beforeEach(async () => {
    asked = []
    storefront = createServer((request, response) => {
      const { method, url, headers } = request
      asked.push(`${method} ${url} ${headers.authorization}`)
      answer(request, response)
    })
    await new Promise<void>((resolve) =>
      storefront.listen(0, "127.0.0.1", resolve)
    )
    const { port } = storefront.address() as AddressInfo
    process.env.STOREFRONT_URL = `http://127.0.0.1:${port}`
    process.env.REVALIDATE_SECRET = "secret"
    answer = (_request, response) => {
      response.statusCode = 204
      response.end()
    }
  })
  afterEach(async () => {
    process.env.STOREFRONT_URL = STOREFRONT_URL ?? ""
    process.env.REVALIDATE_SECRET = REVALIDATE_SECRET ?? ""
    jest.restoreAllMocks()
    storefront.closeAllConnections()
    await new Promise((resolve) => storefront.close(resolve))
  })

  it("calls the storefront with the secret", async () => {
    await refresh()
    expect(asked).toEqual(["POST /api/revalidate Bearer secret"])
  })

  it.each(["STOREFRONT_URL", "REVALIDATE_SECRET"])(
    "does nothing without %s",
    async (name) => {
      process.env[name] = ""
      await refresh()
      expect(asked).toEqual([])
    }
  )

  it("fails, and names the event, when the storefront refuses", async () => {
    answer = (_request, response) => {
      response.statusCode = 401
      response.end()
    }
    await expect(refresh()).rejects.toThrow(
      'The storefront answered 401 after "storefront_studio.entry.published"'
    )
  })

  it("fails when the storefront does not answer in time", async () => {
    answer = () => {}
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    const asks = jest
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => timeout(50))
    await expect(refresh()).rejects.toThrow("The storefront was not reached")
    expect(asks).toHaveBeenCalledWith(10_000)
  })
})
