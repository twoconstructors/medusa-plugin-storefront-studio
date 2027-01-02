import type * as Sdk from "../sdk"

// The store's admin build fills these in, and the module reads them once.
Object.assign(globalThis, {
  __BACKEND_URL__: "https://store.example/",
  __AUTH_TYPE__: "session",
  __JWT_TOKEN_STORAGE_KEY__: "",
})
const { DetailedError, postFile, postWithDetails } = require("../sdk") as typeof Sdk

const answerWith = (body: string, init: ResponseInit) =>
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(() => Promise.resolve(new Response(body, init)))

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe("postWithDetails", () => {
  it("sends the change to the store, with the login and an end", async () => {
    const fetch = answerWith(JSON.stringify({ id: "one" }), { status: 200 })
    await expect(postWithDetails("/admin/x", { a: 1 })).resolves.toEqual({
      id: "one",
    })
    const [address, init] = fetch.mock.calls[0]
    expect(address).toBe("https://store.example/admin/x")
    expect(init).toMatchObject({
      method: "POST",
      body: '{"a":1}',
      credentials: "include",
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it("keeps all that the server says about a refusal", async () => {
    const details = {
      message: "No",
      code: "invalid_content",
      errors: [{ path: "title" }],
    }
    answerWith(JSON.stringify(details), { status: 400 })
    const error = await postWithDetails("/admin/x").catch((error) => error)
    expect(error).toBeInstanceOf(DetailedError)
    expect(error).toMatchObject({
      status: 400,
      message: "No",
      code: "invalid_content",
      details,
    })
  })

  it.each(["<html>Bad gateway</html>", "", "null"])(
    "has the status also when the answer is %j",
    async (body) => {
      answerWith(body, { status: 502, statusText: "Bad Gateway" })
      const error = await postWithDetails("/admin/x").catch((error) => error)
      expect(error).toMatchObject({ status: 502, message: "Bad Gateway" })
    }
  )
})

describe("postFile", () => {
  /** What the browser would do is done by the test. */
  class FakeRequest {
    static last: FakeRequest
    upload: {
      onprogress?: (event: { loaded: number; total: number }) => void
      onload?: () => void
    } = {}
    status = 0
    statusText = ""
    responseText = ""
    withCredentials = false
    onloadend?: () => void
    open = jest.fn()
    setRequestHeader = jest.fn()
    send = jest.fn()
    abort = jest.fn(() => this.onloadend?.())
    constructor() {
      FakeRequest.last = this
    }
    answer(status: number, responseText: string) {
      Object.assign(this, { status, responseText })
      this.onloadend?.()
    }
  }
  const before = globalThis.XMLHttpRequest
  beforeEach(() => {
    jest.useFakeTimers()
    globalThis.XMLHttpRequest = FakeRequest as never
  })
  afterEach(() => {
    globalThis.XMLHttpRequest = before
  })

  const send = async () => {
    const controller = new AbortController()
    const onProgress = jest.fn()
    const answer = postFile("/admin/x", new File(["x"], "x.png"), {
      signal: controller.signal,
      onProgress,
    }).then(
      (value) => ({ value }),
      (error: unknown) => ({ error })
    )
    await jest.advanceTimersByTimeAsync(0)
    return { answer, controller, onProgress, request: FakeRequest.last }
  }

  it("ends when it stands still, and not while it moves", async () => {
    const { answer, request, onProgress } = await send()
    for (const loaded of [1, 2, 3]) {
      await jest.advanceTimersByTimeAsync(50_000)
      request.upload.onprogress?.({ loaded, total: 4 })
    }
    expect(request.abort).not.toHaveBeenCalled()
    expect(onProgress).toHaveBeenLastCalledWith(0.75)
    await jest.advanceTimersByTimeAsync(60_000)
    expect(request.abort).toHaveBeenCalledTimes(1)
    expect(await answer).toEqual({ error: expect.any(TypeError) })
  })

  it("waits for the answer as long again once all is sent", async () => {
    const { answer, request } = await send()
    await jest.advanceTimersByTimeAsync(50_000)
    request.upload.onload?.()
    await jest.advanceTimersByTimeAsync(50_000)
    request.answer(200, '{"id":"one"}')
    expect(await answer).toEqual({ value: { id: "one" } })
    await jest.advanceTimersByTimeAsync(120_000)
    expect(request.abort).not.toHaveBeenCalled()
  })

  it("says why it was refused, and ends when it is called off", async () => {
    const refused = await send()
    refused.request.answer(400, '{"message":"No","code":"too_large"}')
    expect(await refused.answer).toMatchObject({
      error: { status: 400, code: "too_large" },
    })
    const cancelled = await send()
    cancelled.controller.abort()
    expect(await cancelled.answer).toEqual({ error: expect.any(TypeError) })
  })
})
