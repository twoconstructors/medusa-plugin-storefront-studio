import { connectToEditor } from "../connect.js"

const ADMIN = "https://admin.example.com"
const REFRESH = { source: "storefront-studio", type: "refresh" }

/** A page in the editor's frame, as far as the connection uses it. */
function setUp({ isFramed = true, adminUrl = ADMIN } = {}) {
  const editor = { postMessage: jest.fn() }
  const page = new EventTarget() as EventTarget & { parent: unknown }
  page.parent = isFramed ? editor : page
  const onRefresh = jest.fn()
  const onToken = jest.fn()
  const disconnect = connectToEditor(page as Window, adminUrl, {
    onRefresh,
    onToken,
  })
  const receive = (data: unknown, from: object = {}) =>
    page.dispatchEvent(
      Object.assign(new Event("message"), {
        data,
        origin: ADMIN,
        source: editor,
        ...from,
      })
    )
  /** Gives back whether the browser would follow it. */
  const click = (isLink: boolean) => {
    const event = new Event("click", { cancelable: true })
    Object.defineProperty(event, "target", {
      value: { closest: () => (isLink ? {} : null) },
    })
    return page.dispatchEvent(event)
  }
  return { editor, page, onRefresh, onToken, disconnect, receive, click }
}

describe("connectToEditor", () => {
  it.each([ADMIN, `${ADMIN}/`, `${ADMIN}/app`])(
    "tells only the editor at %s that it listens",
    (adminUrl) => {
      const { editor } = setUp({ adminUrl })
      expect(editor.postMessage.mock.calls).toEqual([
        [{ source: "storefront-studio", type: "ready" }, ADMIN],
      ])
    }
  )

  it.each(["localhost:9000", "admin.example.com", "data:text/html,a", ""])(
    "refuses %j as the admin's address, and does not listen",
    (adminUrl) => {
      const editor = { postMessage: jest.fn() }
      const page = Object.assign(new EventTarget(), { parent: editor })
      const listen = jest.spyOn(page, "addEventListener")
      expect(() =>
        connectToEditor(page as unknown as Window, adminUrl, {
          onRefresh: jest.fn(),
          onToken: jest.fn(),
        })
      ).toThrow()
      expect(listen).not.toHaveBeenCalled()
      expect(editor.postMessage).not.toHaveBeenCalled()
    }
  )

  it("refreshes when the editor says so", () => {
    const { receive, onRefresh, onToken } = setUp()
    receive(REFRESH)
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(onToken).not.toHaveBeenCalled()
  })

  it("takes a new token", () => {
    const { receive, onRefresh, onToken } = setUp()
    receive({ source: "storefront-studio", type: "token", token: "abc" })
    expect(onToken.mock.calls).toEqual([["abc"]])
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it.each([
    ["another origin", { origin: "https://evil.example" }],
    ["another origin that begins the same", { origin: `${ADMIN}.evil.example` }],
    ["another scheme", { origin: "http://admin.example.com" }],
    ["another window", { source: { postMessage: jest.fn() } }],
    ["no window", { source: null }],
  ])("ignores a message from %s", (_, from) => {
    const { receive, onRefresh } = setUp()
    receive(REFRESH, from)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it.each([
    [null],
    ["refresh"],
    [{ type: "refresh" }],
    [{ source: "other", type: "refresh" }],
    [{ source: "storefront-studio", type: "unknown" }],
    [{ source: "storefront-studio", type: "token" }],
    [{ source: "storefront-studio", type: "token", token: 1 }],
  ])("ignores the message %j", (data) => {
    const { receive, onRefresh, onToken } = setUp()
    receive(data)
    expect(onRefresh).not.toHaveBeenCalled()
    expect(onToken).not.toHaveBeenCalled()
  })

  it("does not follow a link, and leaves other clicks alone", () => {
    const { click } = setUp()
    expect(click(true)).toBe(false)
    expect(click(false)).toBe(true)
  })

  it("ends when it is told to", () => {
    const { disconnect, receive, onRefresh, click } = setUp()
    disconnect()
    receive(REFRESH)
    expect(onRefresh).not.toHaveBeenCalled()
    expect(click(true)).toBe(true)
  })

  it("does nothing on a page that is not in a frame", () => {
    const { page, receive, onRefresh, click } = setUp({ isFramed: false })
    receive(REFRESH, { source: page })
    expect(onRefresh).not.toHaveBeenCalled()
    expect(click(true)).toBe(true)
  })
})
