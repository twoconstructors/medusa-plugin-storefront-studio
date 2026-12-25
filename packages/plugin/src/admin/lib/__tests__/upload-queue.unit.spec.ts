/// <reference types="jest" />
import { FetchError } from "@medusajs/js-sdk"
import { MAX_IMAGE_SIZE } from "../../../images/formats"
import {
  canSendAgain,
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

const fileOf = (name: string, size = 3): File => {
  const file = new File(["abc"], name)
  Object.defineProperty(file, "size", { value: size })
  return file
}

/** Lets everything run that waits for nothing else. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

function setUp(remove = jest.fn(async (_image: Image): Promise<unknown> => null)) {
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
  const queue = new UploadQueue<Image>({ send, remove })
  return {
    queue,
    sent,
    remove,
    add: (...names: string[]) =>
      queue.add(names.map((name) => ({ file: fileOf(name) }))),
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
    add("a", "b", "c", "d")
    add("e")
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

  it("says how much is sent, and when the server has all of it", () => {
    const { sent, add, first } = setUp()
    add("a")
    expect(first()).toMatchObject({ status: "sending", sent: 0 })
    sent[0].onProgress(0.4)
    expect(first()).toMatchObject({ status: "sending", sent: 0.4 })
    sent[0].onProgress(1)
    expect(first().status).toBe("storing")
  })

  it("does not send what the browser knows to be refused", () => {
    const { queue, names } = setUp()
    queue.add([
      { file: fileOf("largest", MAX_IMAGE_SIZE) },
      { file: fileOf("larger", MAX_IMAGE_SIZE + 1) },
      { file: fileOf("folder"), isFolder: true },
    ])
    expect(names()).toEqual(["largest"])
    expect(queue.getState().uploads.slice(1)).toMatchObject([
      { failure: { reason: "refused", error: { code: "image_too_large" } } },
      { failure: { reason: "folder" } },
    ])
  })

  it("stops one that is being sent, and forgets one that waits", async () => {
    const { queue, sent, remove, add, names, rows } = setUp()
    add("a", "b", "c", "d", "e")
    const [a, , , d] = queue.getState().uploads

    queue.cancel(d.id)
    queue.cancel(a.id)
    expect(sent[0].signal.aborted).toBe(true)
    await settle()

    expect(names()).toEqual(["a", "b", "c", "e"])
    expect(rows()).toEqual(["b: sending", "c: sending", "e: sending"])
    expect(remove).not.toHaveBeenCalled()
    // The server could have had the last of it, so the list is read again.
    expect(queue.getState().changes).toBe(1)
  })

  it("deletes the image when it was cancelled too late", async () => {
    const { queue, sent, remove, add, first, rows } = setUp()
    add("a")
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
    add("a")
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
    add("a")
    sent[0].onProgress(1)
    queue.cancel(first().id)
    await sent[0].answer({ failure })
    expect(rows()).toEqual(left)
  })

  it("sends one that failed again only when it is told to", async () => {
    const { queue, sent, add, names, first } = setUp()
    add("a")
    await sent[0].answer({ failure: LOST })
    expect(first()).toMatchObject({ status: "failed", failure: LOST })
    expect(names()).toEqual(["a"])
    // It may be in the library, which the list then shows.
    expect(queue.getState().changes).toBe(1)

    queue.sendAgain(first().id)
    expect(names()).toEqual(["a", "a"])
    await sent[1].answer({ image: { id: "1" } })
    expect(first()).toMatchObject({ status: "done", image: { id: "1" } })
  })

  it("keeps what failed until it is dismissed", async () => {
    const { queue, sent, add, rows } = setUp()
    add("a", "b", "c")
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

describe("toUploadFailure", () => {
  const status = (code: number) => new FetchError("text", "text", code)

  it.each([
    ["a lost connection", new TypeError("lost"), false, LOST],
    ["one that was cut off", new TypeError("lost"), true, NOT_STORED],
    ["an error in Medusa, which undoes it", status(500), false, NOT_STORED],
    ["a proxy without Medusa's answer", status(504), false, LOST],
    ["an ended login", status(401), false, { reason: "signed_out" }],
    ["a proxy's limit", status(413), false, { reason: "server_limit" }],
  ])("tells %s", (_, error, isCutOff, failure) => {
    expect(toUploadFailure(error, isCutOff)).toEqual(failure)
  })

  it("keeps the code of a refusal", () => {
    const error = new FetchError("Not safe", "Bad Request", 400, "unsafe_svg")
    const failure = toUploadFailure(error, false)
    expect(failure).toEqual({ reason: "refused", error })
    // The same file would be refused again.
    expect(canSendAgain(failure)).toBe(false)
    expect(canSendAgain(toUploadFailure(status(403), false))).toBe(true)
  })
})
