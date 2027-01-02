import type * as Entries from "../entries"
import type { Entry } from "../entries"

Object.assign(globalThis, {
  __BACKEND_URL__: "/",
  __AUTH_TYPE__: "session",
  __JWT_TOKEN_STORAGE_KEY__: "",
})
const { sendDraft } = require("../entries") as typeof Entries

const ENTRY = { id: "sfentry_1", draft: { revision: 3 } } as Entry
const answerWith = (status: number, body: object = {}) =>
  jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(body), { status }))
const save = (entry: Entry | undefined = ENTRY) =>
  sendDraft("page")({ title: "About" } as never, entry)

let isOnline = true
beforeAll(() =>
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      get onLine() {
        return isOnline
      },
    },
  })
)
afterEach(() => {
  isOnline = true
  jest.restoreAllMocks()
})

describe("what a failed save says", () => {
  it("gives the problems that the server has found", async () => {
    const errors = [{ path: "slug", code: "slug_taken", message: "Taken" }]
    answerWith(400, { code: "invalid_content", errors })
    expect(await save()).toEqual({ errors })
  })

  it("names who was faster", async () => {
    answerWith(409, { code: "revision_conflict", saved_by: { name: "Anna" } })
    expect(await save()).toEqual({
      failure: { reason: "conflict", savedBy: "Anna" },
    })
    answerWith(409, { code: "revision_conflict", saved_by: null })
    expect(await save()).toEqual({
      failure: { reason: "conflict", savedBy: null },
    })
  })

  it("tells an ended login from an entry that is gone", async () => {
    answerWith(401)
    expect(await save()).toEqual({ failure: { reason: "signed_out" } })
    answerWith(404)
    expect(await save()).toEqual({ failure: { reason: "deleted" } })
  })

  it("does not call a new entry deleted", async () => {
    answerWith(404)
    expect(await sendDraft("page")({} as never, undefined)).toMatchObject({
      failure: { reason: "refused" },
    })
  })

  it("keeps any other refusal, for its text", async () => {
    answerWith(403, { message: "Forbidden" })
    expect(await save()).toMatchObject({
      failure: { reason: "refused", error: { status: 403 } },
    })
  })

  it("does not know whether it is stored without an answer", async () => {
    answerWith(500)
    const unknown = { failure: { reason: "no_answer", mayBeStored: true } }
    expect(await save()).toEqual(unknown)
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("lost"))
    expect(await save()).toEqual(unknown)
  })

  it("knows that nothing was sent without a connection", async () => {
    isOnline = false
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"))
    expect(await save()).toEqual({
      failure: { reason: "no_answer", mayBeStored: false },
    })
  })
})
