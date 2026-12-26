/// <reference types="jest" />
import { FetchError } from "@medusajs/js-sdk"
import { MAX_IMAGE_SIZE } from "../../../images/formats"
import {
  canSendAgain,
  REPORTED_WITHIN,
  SENT_AT_ONCE,
  toUploadFailure,
  UploadQueue,
  type SendFile,
  type UploadFailure,
} from "../upload-queue"

type Image = { id: string }
type Answer = Awaited<ReturnType<SendFile<Image>>>

const LOST: UploadFailure = { reason: "no_answer", mayBeStored: true }
const NOT_STORED: UploadFailure = { reason: "no_answer", mayBeStored: false }

const errorOf = (status: number) => new FetchError("text", "text", status)

const fileOf = (name: string, size = 3): File => {
  const file = new File(["abc"], name)
  Object.defineProperty(file, "size", { value: size })
  return file
}

/** Lets everything run that waits for nothing else. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

function setUp(
  remove = jest.fn(async (_image: Image): Promise<unknown> => null)
) {
  /** Who is signed in. Nobody is without it. */
  const login: { user?: string } = { user: "ann" }
  const readUser = async () => {
    if (login.user === undefined) {
      throw errorOf(401)
    }
    return login.user
  }
  /** The requests, in the order in which they were made. */
  const sent: {
    name: string
    signal: AbortSignal
    onProgress: (sent: number) => void
    answer: (answer: Answer) => Promise<unknown>
  }[] = []
  const send: SendFile<Image> = (file, { signal, onProgress }) =>
    new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve({ failure: NOT_STORED }))
      sent.push({
        name: file.name,
        signal,
        onProgress,
        answer: (answer) => {
          resolve(answer)
          return settle()
        },
      })
    })
  const queue = new UploadQueue<Image>({ send, remove, readUser })
  return {
    queue,
    login,
    sent,
    remove,
    add: (...names: string[]) => {
      queue.add(names.map((name) => ({ file: fileOf(name) })))
      return settle()
    },
    names: () => sent.map(({ name }) => name),
    rows: () =>
      queue
        .getState()
        .uploads.map(({ file, status }) => `${file.name}: ${status}`),
    first: () => queue.getState().uploads[0],
  }
}

describe("UploadQueue", () => {
  it("sends a few at a time, in the order in which they were added", async () => {
    const { queue, sent, add, names, rows } = setUp()
    await add("a", "b", "c", "d")
    await add("e")
    expect(SENT_AT_ONCE).toBe(3)
    expect(names()).toEqual(["a", "b", "c"])
    expect(rows()).toEqual([
      "a: sending",
      "b: sending",
      "c: sending",
      "d: waiting",
      "e: waiting",
    ])

    await sent[1].answer({ image: { id: "1" } })
    expect(names()).toEqual(["a", "b", "c", "d"])
    // One that fails makes room too.
    await sent[0].answer({ failure: LOST })
    expect(names()).toEqual(["a", "b", "c", "d", "e"])
    expect(queue.isBusy()).toBe(true)

    for (const { answer } of sent) {
      await answer({ image: { id: "2" } })
    }
    expect(queue.isBusy()).toBe(false)
  })

  it("says how much is sent, and when the server has all of it", async () => {
    const { sent, add, first } = setUp()
    await add("a")
    expect(first()).toMatchObject({ status: "sending", sent: 0 })
    sent[0].onProgress(0.4)
    expect(first()).toMatchObject({ status: "sending", sent: 0.4 })
    sent[0].onProgress(1)
    expect(first().status).toBe("storing")
  })

  it("does not send what the browser knows to be refused", async () => {
    const { queue, names } = setUp()
    queue.add([
      { file: fileOf("largest", MAX_IMAGE_SIZE) },
      { file: fileOf("larger", MAX_IMAGE_SIZE + 1) },
      { file: fileOf("folder"), isFolder: true },
    ])
    await settle()
    expect(names()).toEqual(["largest"])
    expect(queue.getState().uploads.slice(1)).toMatchObject([
      { failure: { reason: "refused", error: { code: "image_too_large" } } },
      { failure: { reason: "folder" } },
    ])
  })

  it("stops one that is being sent, and forgets one that waits", async () => {
    const { queue, sent, remove, add, names, rows } = setUp()
    await add("a", "b", "c", "d", "e")
    const [a, , , d] = queue.getState().uploads

    queue.cancel(d.id)
    queue.cancel(a.id)
    expect(rows()).toEqual([
      "a: cancelling",
      "b: sending",
      "c: sending",
      "e: waiting",
    ])
    sent[0].onProgress(0.4)
    expect(sent[0].signal.aborted).toBe(true)
    await settle()

    expect(names()).toEqual(["a", "b", "c", "e"])
    expect(rows()).toEqual(["b: sending", "c: sending", "e: sending"])
    expect(remove).not.toHaveBeenCalled()
    // The server could have had the last of it, so the list is read again.
    expect(queue.getState().changes).toBe(1)
  })

  describe("when it is not known yet how much is sent", () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] })
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it("stops one that says nothing more of its progress", async () => {
      const { queue, sent, add, first, rows } = setUp()
      await add("a")
      sent[0].onProgress(0.4)
      queue.cancel(first().id)
      jest.advanceTimersByTime(REPORTED_WITHIN - 1)
      expect(sent[0].signal.aborted).toBe(false)
      jest.advanceTimersByTime(1)
      expect(sent[0].signal.aborted).toBe(true)
      expect(rows()).toEqual([])
    })

    it("deletes an image that turns out to be sent already", async () => {
      const { queue, sent, remove, add, first, rows } = setUp()
      await add("a")
      sent[0].onProgress(0.4)
      queue.cancel(first().id)
      sent[0].onProgress(1)
      jest.advanceTimersByTime(REPORTED_WITHIN)
      expect(sent[0].signal.aborted).toBe(false)
      expect(rows()).toEqual(["a: cancelling"])

      await sent[0].answer({ image: { id: "stored" } })

      expect(remove.mock.calls).toEqual([[{ id: "stored" }]])
      expect(rows()).toEqual([])
    })
  })

  it("deletes the image when it was cancelled too late", async () => {
    const { queue, sent, remove, add, first, rows } = setUp()
    await add("a")
    sent[0].onProgress(1)
    queue.cancel(first().id)
    expect(sent[0].signal.aborted).toBe(false)
    expect(rows()).toEqual(["a: cancelling"])

    await sent[0].answer({ image: { id: "stored" } })

    expect(remove.mock.calls).toEqual([[{ id: "stored" }]])
    expect(rows()).toEqual([])
    expect(queue.getState().changes).toBe(1)
  })

  it("says so when an image that was cancelled is there all the same", async () => {
    const remove = jest.fn(async (_image: Image): Promise<unknown> => {
      throw new Error("lost")
    })
    const { queue, sent, add, first } = setUp(remove)
    await add("a")
    sent[0].onProgress(1)
    queue.cancel(first().id)
    await sent[0].answer({ image: { id: "stored" } })
    expect(first()).toMatchObject({ failure: { reason: "not_cancelled" } })
  })

  it.each([
    ["nothing was stored", NOT_STORED, []],
    ["it may be stored", LOST, ["a: failed"]],
  ])("after a late cancel, %s", async (_, failure, left) => {
    const { queue, sent, add, first, rows } = setUp()
    await add("a")
    sent[0].onProgress(1)
    queue.cancel(first().id)
    await sent[0].answer({ failure })
    expect(rows()).toEqual(left)
  })

  it("sends one that failed again only when it is told to", async () => {
    const { queue, sent, add, names, first } = setUp()
    await add("a")
    await sent[0].answer({ failure: LOST })
    expect(first()).toMatchObject({ status: "failed", failure: LOST })
    expect(names()).toEqual(["a"])
    // It may be in the library, which the list then shows.
    expect(queue.getState().changes).toBe(1)

    queue.sendAgain(first().id)
    await settle()
    expect(names()).toEqual(["a", "a"])
    await sent[1].answer({ image: { id: "1" } })
    expect(first()).toMatchObject({ status: "done", image: { id: "1" } })
  })

  it("keeps what failed until it is dismissed", async () => {
    const { queue, sent, add, rows } = setUp()
    await add("a", "b", "c")
    await sent[0].answer({ image: { id: "1" } })
    await sent[1].answer({ failure: NOT_STORED })

    queue.clearDone()
    expect(rows()).toEqual(["b: failed", "c: sending"])

    const [failed, sending] = queue.getState().uploads
    queue.dismiss(sending.id)
    queue.dismiss(failed.id)
    expect(rows()).toEqual(["c: sending"])
  })
})

describe("UploadQueue, when the user signs out", () => {
  it("sends nothing that waited, and keeps it for the same user", async () => {
    const { queue, login, sent, add, names, rows, first } = setUp()
    await add("a", "b", "c", "d")
    login.user = undefined
    await sent[0].answer({ image: { id: "1" } })
    await sent[1].answer({ image: { id: "2" } })
    expect(names()).toEqual(["a", "b", "c"])

    // A screen opens, and nobody has said yet who that is.
    queue.hide()
    expect(rows()).toEqual([])
    await expect(queue.checkUser()).rejects.toThrow()
    expect(rows()).toEqual([])

    login.user = "ann"
    await queue.checkUser()
    expect(rows()).toEqual(["a: done", "b: done", "c: sending", "d: failed"])
    expect(queue.getState().uploads[3]).toMatchObject({
      failure: { reason: "signed_out" },
    })
    // Not by itself, also now.
    await settle()
    expect(names()).toEqual(["a", "b", "c"])

    queue.clearDone()
    queue.cancel(first().id)
    sent[2].onProgress(0.4)
    queue.sendAgain(first().id)
    await settle()
    expect(names()).toEqual(["a", "b", "c", "d"])
  })

  it("stops and forgets everything for another user", async () => {
    const { queue, login, sent, remove, add, names, rows, first } = setUp()
    await add("failed")
    await sent[0].answer({ failure: NOT_STORED })
    await add("a", "b", "c", "waiting")

    login.user = "bea"
    queue.hide()
    expect(rows()).toEqual([])
    // One of hers does not wait for the others, or go with them.
    await add("hers")

    expect(sent.slice(1, 4).map(({ signal }) => signal.aborted)).toEqual([
      true,
      true,
      true,
    ])
    await settle()
    expect(names()).toEqual(["failed", "a", "b", "c", "hers"])
    expect(rows()).toEqual(["hers: sending"])
    expect(first().user).toBe("bea")
    expect(remove).not.toHaveBeenCalled()
  })

  it("does not send again for another user, who signed in elsewhere", async () => {
    const { queue, login, sent, add, names, rows, first } = setUp()
    await add("a")
    await sent[0].answer({ failure: NOT_STORED })
    login.user = "bea"
    queue.sendAgain(first().id)
    await settle()
    expect(names()).toEqual(["a"])
    expect(rows()).toEqual([])
  })

  it.each([undefined, "bea"])(
    "deletes no image that was cancelled too late, as %s",
    async (user) => {
      const { queue, login, sent, remove, add, first, rows } = setUp()
      await add("a")
      sent[0].onProgress(1)
      queue.cancel(first().id)
      login.user = user
      await sent[0].answer({ image: { id: "stored" } })
      expect(remove).not.toHaveBeenCalled()
      expect(rows()).toEqual(user ? [] : ["a: failed"])
    }
  )

  it("forgets what nobody can be named for", async () => {
    const { queue, login, add, rows } = setUp()
    login.user = undefined
    await add("a")
    expect(rows()).toEqual(["a: failed"])
    queue.hide()
    login.user = "bea"
    await queue.checkUser()
    expect(rows()).toEqual([])
  })
})

describe("toUploadFailure", () => {
  it.each([
    ["a lost connection", new TypeError("lost"), false, LOST],
    ["one that was cut off", new TypeError("lost"), true, NOT_STORED],
    // Both can come after the image was stored.
    ["an error in Medusa", errorOf(500), false, LOST],
    ["a proxy without Medusa's answer", errorOf(504), false, LOST],
    ["a proxy with a code of its own", errorOf(524), false, LOST],
    ["an error before all was sent", errorOf(502), true, NOT_STORED],
    ["an ended login", errorOf(401), false, { reason: "signed_out" }],
    ["a proxy's limit", errorOf(413), false, { reason: "server_limit" }],
  ])("tells %s", (_, error, isCutOff, failure) => {
    expect(toUploadFailure(error, isCutOff)).toEqual(failure)
  })

  it("keeps the code of a refusal", () => {
    const error = new FetchError("Not safe", "Bad Request", 400, "unsafe_svg")
    const failure = toUploadFailure(error, false)
    expect(failure).toEqual({ reason: "refused", error })
    // The same file would be refused again.
    expect(canSendAgain(failure)).toBe(false)
    expect(canSendAgain(toUploadFailure(errorOf(403), false))).toBe(true)
  })
})
