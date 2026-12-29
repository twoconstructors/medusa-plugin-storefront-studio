/** What the example storefront's server does with a visitor's message. */
import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
const {
  sendMessage,
} = require("../../../../storefront/lib/contact-form.ts")

const place = { entryId: "sfentry_1", blockId: "sfcontact_1", locale: "de-DE" }
const fields = { name: "Ilze", email: "ilze@example.com", message: "Hello" }

describe("sendMessage", () => {
  let medusa: Server
  let answer: RequestListener
  /** The path of each request. */
  let asked: string[]
  let logged: jest.SpyInstance

  beforeEach(async () => {
    asked = []
    medusa = createServer((request, response) => {
      asked.push(request.url!)
      answer(request, response)
    })
    await new Promise<void>((resolve) => medusa.listen(0, "127.0.0.1", resolve))
    const { port } = medusa.address() as AddressInfo
    process.env.MEDUSA_URL = `http://127.0.0.1:${port}`
    process.env.MEDUSA_PUBLISHABLE_KEY = "pk_test"
    logged = jest.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(async () => {
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/ilze|hello/i)
    jest.restoreAllMocks()
    medusa.closeAllConnections()
    await new Promise((resolve) => medusa.close(resolve))
  })

  it("sends it to its form, in its language", async () => {
    answer = (_request, response) => response.end('{"success":true}')
    expect(await sendMessage(place, fields)).toEqual({ status: "sent" })
    expect(asked).toEqual([
      "/store/content/forms/sfentry_1/sfcontact_1?locale=de-DE",
    ])
  })

  it("fails when Medusa does not answer in time", async () => {
    answer = () => {}
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    const asks = jest
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => timeout(50))
    expect(await sendMessage(place, fields)).toEqual({ status: "failed" })
    expect(asks).toHaveBeenCalledWith(15_000)
    expect(asked).toHaveLength(1)
  })

  it("fails when Medusa is not there, or answers something else", async () => {
    answer = (_request, response) => {
      response.statusCode = 502
      response.end("<html>Bad gateway</html>")
    }
    expect(await sendMessage(place, fields)).toEqual({ status: "failed" })
    answer = ({ socket }) => {
      socket.destroy()
    }
    expect(await sendMessage(place, fields)).toEqual({ status: "failed" })
  })

  it.each([
    null,
    { ...place, entryId: ".." },
    { ...place, blockId: ".." },
    { ...place, blockId: "a/b" },
    { ...place, entryId: undefined },
  ])("asks nothing for a form such as %j", async (wrong) => {
    expect(await sendMessage(wrong, fields)).toEqual({
      status: "failed",
    })
    expect(asked).toEqual([])
  })
})
