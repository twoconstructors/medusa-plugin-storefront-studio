/// <reference types="jest" />
import type {
  ContentError,
  DefinitionDescription,
  DraftContent,
} from "../../../../definitions"
import {
  FIRST_RETRY_DELAY,
  LAST_RETRY_DELAY,
  SAVE_DELAY,
} from "../../../../definitions/pauses"
import {
  copyOf,
  itemsOf,
  moved,
  withItems,
  withKey,
  withNewKey,
  type EditedBlock,
  type EditedItem,
} from "../blocks"
import { withEveryField } from "../../texts/definitions"
import {
  blockFieldPath,
  blockLocalesPath,
  itemFieldPath,
  translationPath,
} from "../draft-parts"
import {
  contentBeside,
  DraftStore,
  type SaveFailure,
  type StoredDraft,
} from "../draft-store"
import type { MedusaEdit } from "../medusa-edits"

type Status = "draft" | "published" | "changed"
type Entry = {
  id: string
  status: Status
  draft: StoredDraft
  medusa_edits: MedusaEdit[] | null
  scheduled?: {
    revision: number
    starts_at: string
    ends_at: string | null
  } | null
}
type Answer =
  | { entry: Entry; warnings?: ContentError[] }
  | { errors: ContentError[] }
  | { failure: SaveFailure }

/** Never sent, or sent and without an answer. */
const OFFLINE = { reason: "no_answer", mayBeStored: false } as const
const LOST = { reason: "no_answer", mayBeStored: true } as const

const TIMES = { starts_at: "2027-01-18T07:00:00.000Z", day: "2027-01-18" }

const EMPTY: DraftContent = {
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: { seo_title: "", hide_from_search: false },
  translations: {},
  blocks: [],
}

const text = (name: string) => ({
  name,
  kind: "text" as const,
  label: name,
  required: false,
  translatable: true,
})
const FAQ: DefinitionDescription = {
  type: "faq",
  label: "FAQ",
  description: null,
  fields: [
    text("heading"),
    {
      ...text("questions"),
      kind: "list",
      translatable: false,
      fields: [text("question"), text("link")],
    },
  ],
  together: [],
}

const HIDDEN = {
  translations: { "de-DE": { is_enabled: false, slug: "x", fields: {} } },
  blocks: [
    { id: "b1", type: "hero", locales: null, fields: {}, translations: {} },
  ],
}

const refusedAt = (path: string): ContentError => ({
  path,
  code: "invalid_slug",
  message: `No ${path}`,
})

/** A store whose requests wait until the test answers them. */
function open(
  draft?: Partial<DraftContent>,
  withEveryField?: (content: DraftContent) => DraftContent
) {
  const requests: {
    content: DraftContent
    entry: Entry | undefined
    answer: (answer: Answer) => void
  }[] = []
  type Read = { entry: Entry } | { failure: SaveFailure }
  const reads: ((answer: Read) => void)[] = []
  const publishes: { entry: Entry; answer: (answer: Answer) => void }[] = []
  const schedules: { entry: Entry; answer: (answer: Answer) => void }[] = []
  const restores: {
    entry: Entry
    number: number
    answer: (answer: Answer) => void
  }[] = []
  const versionReads: ((
    answer: { content: DraftContent } | { failure: SaveFailure }
  ) => void)[] = []
  const store = new DraftStore<Entry>({
    entry: draft && {
      id: "e1",
      status: "draft",
      draft: { ...EMPTY, ...draft, revision: 1, saved_by: null },
      medusa_edits: [],
    },
    empty: EMPTY,
    send: (content, entry) =>
      new Promise((answer) => {
        requests.push({ content, entry, answer })
      }),
    publish: (entry) =>
      new Promise((answer) => {
        publishes.push({ entry, answer })
      }),
    schedule: (entry) =>
      new Promise((answer) => {
        schedules.push({ entry, answer })
      }),
    restore: (entry, number) =>
      new Promise((answer) => {
        restores.push({ entry, number, answer })
      }),
    read: () => new Promise((answer) => reads.push(answer)),
    readVersion: () => new Promise((answer) => versionReads.push(answer)),
    withEveryField,
  })
  /** Lets the answer arrive, and what follows from it happen. */
  const settle = () => jest.advanceTimersByTimeAsync(0)
  return {
    store,
    requests,
    pause: () => jest.advanceTimersByTimeAsync(SAVE_DELAY),
    /** Stores what was sent, as the server does. */
    accept: async (
      index: number,
      change: Partial<DraftContent> = {},
      warnings: ContentError[] = []
    ) => {
      const { content, entry, answer } = requests[index]
      const revision = (entry?.draft.revision ?? 0) + 1
      answer({
        entry: {
          id: "e1",
          status: entry && entry.status !== "draft" ? "changed" : "draft",
          draft: { ...content, ...change, revision, saved_by: null },
          medusa_edits: [],
        },
        warnings,
      })
      await settle()
    },
    publishes,
    /** Answers a publish, by default as the server does when it is live. */
    answerPublish: async (index: number, answer?: Answer) => {
      // It is sent only when the saves before it are done.
      await settle()
      const { entry } = publishes[index]
      publishes[index].answer(
        answer ?? { entry: { ...entry, status: "published" } }
      )
      await settle()
    },
    schedules,
    /** Answers a schedule, by default as the server does when it is kept. */
    answerSchedule: async (index: number, answer?: Answer) => {
      await settle()
      const { entry } = schedules[index]
      schedules[index].answer(
        answer ?? {
          entry: {
            ...entry,
            scheduled: {
              ...TIMES,
              ends_at: null,
              revision: entry.draft.revision,
            },
          },
        }
      )
      await settle()
    },
    restores,
    /** Answers a restore, by default as the server does with this content. */
    answerRestore: async (
      index: number,
      content: Partial<DraftContent>,
      answer?: Answer
    ) => {
      await settle()
      const { entry } = restores[index]
      const revision = entry.draft.revision + 1
      restores[index].answer(
        answer ?? {
          entry: {
            ...entry,
            status: entry.status === "draft" ? "draft" : "changed",
            draft: { ...EMPTY, ...content, revision, saved_by: null },
          },
        }
      )
      await settle()
    },
    /** Answers the last read of a version. */
    findVersion: async (
      content: Partial<DraftContent> | undefined,
      failure: SaveFailure = OFFLINE
    ) => {
      versionReads.at(-1)!(
        content ? { content: { ...EMPTY, ...content } } : { failure }
      )
      await settle()
    },
    /** How often the entry was read again. */
    readCount: () => reads.length,
    /** Answers the last read with what is stored. */
    find: async (
      revision: number,
      content: Partial<DraftContent>,
      savedBy?: string,
      status: Status = "draft",
      medusa_edits: MedusaEdit[] = [],
      scheduled: Entry["scheduled"] = null
    ) => {
      const saved_by =
        savedBy === undefined ? null : { id: "u1", name: savedBy }
      reads.at(-1)!({
        entry: {
          id: "e1",
          status,
          draft: { ...EMPTY, ...content, revision, saved_by },
          medusa_edits,
          scheduled,
        },
      })
      await settle()
    },
    failToFind: async (failure: SaveFailure) => {
      reads.at(-1)!({ failure })
      await settle()
    },
    refuse: async (index: number, ...paths: string[]) => {
      requests[index].answer({ errors: paths.map(refusedAt) })
      await settle()
    },
    fail: async (index: number, failure: SaveFailure) => {
      requests[index].answer({ failure })
      await settle()
    },
  }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("DraftStore", () => {
  it("saves once, a pause after the last change", async () => {
    const { store, requests, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await jest.advanceTimersByTimeAsync(SAVE_DELAY - 1)
    store.change({ title: "Abc" })
    await jest.advanceTimersByTimeAsync(SAVE_DELAY - 1)
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saving")

    await jest.advanceTimersByTimeAsync(1)
    expect(requests).toHaveLength(1)
    expect(requests[0].content.title).toBe("Abc")
    expect(requests[0].entry?.draft.revision).toBe(1)
    await accept(0)
    expect(store.getState().progress).toBe("saved")
    expect(store.isUnsaved()).toBe(false)
  })

  it("does not save a change that was undone", async () => {
    const { store, requests, pause } = open()
    store.change({ title: "A" })
    store.change({ title: "" })
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("creates once, and saves then what was typed meanwhile", async () => {
    const { store, requests, pause, accept } = open()
    store.change({ title: "A" })
    await pause()
    store.change({ title: "Ab" })
    await pause()
    store.change({ slug: "ab" })
    await pause()
    expect(requests).toHaveLength(1)

    await accept(0)
    expect(requests).toHaveLength(2)
    expect(requests[1].entry?.id).toBe("e1")
    expect(requests[1].content).toMatchObject({ title: "Ab", slug: "ab" })
    await accept(1)
    expect(requests).toHaveLength(2)
    expect(store.getState().content).toMatchObject({ title: "Ab", slug: "ab" })
    expect(store.getState().progress).toBe("saved")
  })

  it("waits for a pause also after a slow save", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await pause()
    store.change({ title: "Abc" })
    await accept(0)
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      content: { title: "Abc" },
      progress: "saving",
    })
    await pause()
    expect(requests).toHaveLength(2)
  })

  it("saves a change that was undone while it was on its way", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    await pause()
    store.change({ title: "A" })
    expect(store.isUnsaved()).toBe(true)
    await accept(0)
    expect(requests[1].content.title).toBe("A")
  })

  it("takes over what the server made of a value and of what is not shown", async () => {
    const { store, requests, pause, accept } = open({ ...HIDDEN, title: "A" })
    store.change({ title: "  ", "fields.seo_title": "S" })
    await pause()
    expect(requests[0].content).toEqual({
      ...EMPTY,
      ...HIDDEN,
      title: "  ",
      fields: { seo_title: "S", hide_from_search: false },
    })
    await accept(0, { title: "", translations: {} })
    expect(store.getState().content).toMatchObject({
      title: "",
      translations: {},
    })
    expect(requests).toHaveLength(1)
  })

  it("saves the rest without a refused value", async () => {
    const { store, requests, pause, accept, refuse } = open({ slug: "old" })
    store.change({ title: "New", slug: "No!" })
    await pause()
    await refuse(0, "slug")
    expect(requests[1].content).toMatchObject({ title: "New", slug: "old" })
    await accept(1)
    expect(store.getState()).toMatchObject({
      content: { title: "New", slug: "No!" },
      refused: { slug: refusedAt("slug") },
      progress: "incomplete",
    })
    expect(store.isUnsaved()).toBe(true)
    expect(await store.finish()).toBe(false)
    expect(requests).toHaveLength(2)

    // Another value is tried again.
    store.change({ slug: "new" })
    expect(store.getState().refused).toEqual({})
    await pause()
    expect(requests[2].content.slug).toBe("new")
    await accept(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("fails when what is refused cannot be left out", async () => {
    const { store, requests, pause, refuse } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await refuse(0, "")
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "refused", error: refusedAt("") },
      refused: {},
    })
  })

  it("keeps what could not be sent, and tries again", async () => {
    const { store, requests, pause, accept, fail } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await fail(0, OFFLINE)
    expect(store.getState()).toMatchObject({
      content: { title: "B" },
      progress: "failed",
      failure: OFFLINE,
    })
    const saved = store.save()
    expect(store.getState().progress).toBe("saving")
    await accept(1)
    await saved
    expect(requests).toHaveLength(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("finishes at once, with what is typed meanwhile", async () => {
    const { store, requests, accept } = open({ title: "A" })
    store.change({ title: "B" })
    const finished = store.finish()
    expect(requests).toHaveLength(1)
    store.change({ title: "C" })
    await accept(0)
    expect(requests[1].content.title).toBe("C")
    await accept(1)
    expect(await finished).toBe(true)
  })

  it("does not finish when a save fails", async () => {
    const { store, requests, fail } = open({ title: "A" })
    store.change({ title: "B" })
    const finished = store.finish()
    await fail(0, OFFLINE)
    expect(await finished).toBe(false)
    expect(requests).toHaveLength(1)
  })
})

describe("DraftStore before a publish", () => {
  it("saves what is on the screen, and publishes nothing", async () => {
    const { store, requests, publishes, accept } = open()
    // A new page without anything in it.
    expect(await store.prepare()).toBe(false)

    store.change({ title: "A" })
    const prepared = store.prepare()
    await accept(0)
    expect(await prepared).toBe(true)
    expect(requests).toHaveLength(1)
    expect(publishes).toHaveLength(0)
  })

  it("is not ready while something is not saved, or not known to be", async () => {
    const { store, fail, refuse, accept, find } = open({ slug: "a" })
    store.change({ slug: "b" })
    let prepared = store.prepare()
    await refuse(0, "slug")
    expect(await prepared).toBe(false)

    store.change({ slug: "c" })
    prepared = store.prepare()
    await fail(1, OFFLINE)
    expect(await prepared).toBe(false)

    prepared = store.prepare()
    await accept(2)
    expect(await prepared).toBe(true)

    store.change({ slug: "d" })
    prepared = store.prepare()
    await fail(3, LOST)
    expect(await prepared).toBe(false)
    prepared = store.prepare()
    await find(7, { slug: "theirs" }, "Ann")
    expect(await prepared).toBe(false)
  })

  it("has nothing to publish when it is live as it is", async () => {
    const { store, answerPublish } = open({ title: "A" })
    void store.publish()
    // It waits for the one that is under way.
    const prepared = store.prepare()
    await answerPublish(0)
    expect(await prepared).toBe(false)
  })

  it("looks up a publish whose answer was lost, and does not publish again", async () => {
    const { store, publishes, answerPublish, failToFind, find } = open({
      title: "A",
    })
    void store.publish()
    await answerPublish(0, { failure: LOST })
    await failToFind(OFFLINE)

    const prepared = store.prepare()
    await find(1, { title: "A" }, undefined, "published")
    expect(await prepared).toBe(false)
    expect(store.getState().progress).toBe("live")
    expect(publishes).toHaveLength(1)
  })

  it("is ready again when the lost publish is not live, and not while nobody knows", async () => {
    const { store, publishes, answerPublish, failToFind, find } = open({
      title: "A",
    })
    void store.publish()
    await answerPublish(0, { failure: LOST })
    await failToFind(OFFLINE)

    let prepared = store.prepare()
    await failToFind(OFFLINE)
    expect(await prepared).toBe(false)
    expect(store.getState().failure).toEqual(OFFLINE)

    prepared = store.prepare()
    await find(1, { title: "A" })
    expect(await prepared).toBe(true)
    expect(publishes).toHaveLength(1)
  })

  it("has nothing to save when a channel was unticked and ticked again", async () => {
    const { store, requests, pause } = open({ sales_channel_ids: ["a", "b"] })
    store.change({ sales_channel_ids: ["b"] })
    store.change({ sales_channel_ids: ["b", "a"] })
    expect(store.isUnsaved()).toBe(false)
    await pause()
    expect(requests).toHaveLength(0)
    store.undo()
    expect(store.getState().content.sales_channel_ids).toEqual(["b"])
    store.undo()
    expect(store.getState().content.sales_channel_ids).toEqual(["a", "b"])
  })
})

describe("contentBeside", () => {
  it("gives the same blocks and items their keys, whatever is in them", () => {
    const item = (id: string, question: string) => ({
      id,
      fields: { question, link: "" },
      translations: {},
    })
    const block = (id: string, ...questions: object[]) => ({
      id,
      type: "faq",
      locales: null,
      fields: { heading: "", questions } as never,
      translations: {},
    })
    const { store } = open({
      blocks: [block("b1", item("i1", "New"), item("i2", "B")), block("b2")],
    })
    const { content } = store.getState()
    const live = contentBeside(
      { ...EMPTY, blocks: [block("b3"), block("b1", item("i3", "C"), item("i1", "A"))] },
      content
    )

    const [first] = content.blocks
    const [gone, same] = live.blocks
    expect(content.blocks.map(({ key }) => key)).not.toContain(gone.key)
    expect(same.key).toBe(first.key)
    const [c, a] = itemsOf(same, "questions")
    const [now, b] = itemsOf(first, "questions")
    expect(a).toMatchObject({ key: now.key, fields: { question: "A" } })
    expect([now.key, b.key]).not.toContain(c.key)
  })
})

describe("DraftStore without an answer", () => {
  it("tries again by itself, less and less often, and says so all the time", async () => {
    const { store, requests, pause, fail, accept } = open({ title: "A" })
    const close = store.open()
    store.change({ title: "B" })
    await pause()
    let delay = FIRST_RETRY_DELAY
    for (let index = 0; index < 6; index++) {
      await fail(index, OFFLINE)
      await jest.advanceTimersByTimeAsync(delay - 1)
      expect(requests).toHaveLength(index + 1)
      await jest.advanceTimersByTimeAsync(1)
      expect(requests).toHaveLength(index + 2)
      expect(store.getState().progress).toBe("failed")
      delay = Math.min(delay * 2, LAST_RETRY_DELAY)
    }

    // What is typed meanwhile goes with it, and the connection comes back.
    await fail(6, OFFLINE)
    store.change({ title: "Bc" })
    expect(store.getState().progress).toBe("failed")
    store.retry()
    expect(requests[7].content.title).toBe("Bc")
    await accept(7)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
    })

    // Not any more once the editor is closed.
    store.change({ title: "C" })
    await pause()
    await fail(8, OFFLINE)
    close()
    await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
    expect(requests).toHaveLength(9)
  })

  it("has nothing left to say when the change was undone", async () => {
    const { store, pause, fail } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await fail(0, OFFLINE)
    store.change({ title: "A" })
    expect(store.getState().progress).toBe("saved")
    expect(store.isUnsaved()).toBe(false)
  })

  it("goes on from its own save, with what was typed since", async () => {
    const { store, requests, pause, fail, find, accept, readCount } = open({
      title: "A",
      slug: "a",
    })
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    store.change({ slug: "b" })
    await pause()
    expect(readCount()).toBe(1)
    expect(requests).toHaveLength(1)

    await find(2, { title: "B", slug: "a" }, "Anna")
    expect(requests).toHaveLength(2)
    expect(requests[1].entry?.draft.revision).toBe(2)
    expect(requests[1].content).toMatchObject({ title: "B", slug: "b" })
    await accept(1)
    expect(store.getState().progress).toBe("saved")
  })

  it("knows its own save of a draft from before a number was there", async () => {
    const { store, pause, fail, find } = open(
      { title: "A", fields: {} },
      (content) => ({ ...content, fields: { limit: 4, ...content.fields } })
    )
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    void store.save()
    await find(2, { title: "B", fields: { limit: 4 } }, "Me")
    expect(store.getState()).toMatchObject({
      content: { title: "B" },
      progress: "saved",
      failure: undefined,
    })
  })

  it("reads also when the change was undone, because it can be stored", async () => {
    const { store, requests, pause, fail, find } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    store.change({ title: "A" })
    expect(store.isUnsaved()).toBe(true)
    await pause()
    await find(2, { title: "B" })
    expect(requests[1].content.title).toBe("A")
  })

  it("sends again what was not stored, and knows it when it arrives late", async () => {
    const { store, requests, pause, fail, find, accept } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    void store.save()
    await find(1, { title: "A" })
    expect(requests).toHaveLength(2)

    await fail(1, { reason: "conflict", savedBy: "Anna" })
    await find(2, { title: "B" }, "Anna")
    expect(store.getState().progress).toBe("saved")
    store.change({ title: "C" })
    await pause()
    expect(requests[2].entry?.draft.revision).toBe(2)
    await accept(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("sends again what the server undid, which has a new revision", async () => {
    const { store, requests, pause, fail, find, accept } = open({
      ...HIDDEN,
      title: "A",
    })
    const [block] = store.getState().content.blocks
    store.change({ title: "B" })
    store.changeBlocks((blocks) => [withKey(HIDDEN.blocks[0]), ...blocks])
    store.changeBlocks(([added, ...others]) => [
      { ...added, id: undefined },
      ...others,
    ])
    await pause()
    await fail(0, LOST)
    void store.save()
    await find(3, { ...HIDDEN, title: "A" }, "Anna")

    expect(store.getState().failure).toBeUndefined()
    expect(requests).toHaveLength(2)
    expect(requests[1].entry?.draft.revision).toBe(3)
    expect(requests[1].content).toEqual(requests[0].content)
    expect(store.getState().content.blocks[1].key).toBe(block.key)
    await accept(1)
    expect(store.getState().progress).toBe("saved")
  })

  it("stops when the one who saved was someone else", async () => {
    const { store, requests, pause, fail, find } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    void store.save()
    await find(2, { title: "Theirs" }, "Ben")
    expect(store.getState().failure).toEqual({
      reason: "conflict",
      savedBy: "Ben",
    })
    expect(requests).toHaveLength(1)
  })

  it("reads again until there is an answer", async () => {
    const { store, requests, pause, fail, failToFind, find, readCount } = open({
      title: "A",
    })
    store.open()
    store.change({ title: "B" })
    await pause()
    await fail(0, LOST)
    await jest.advanceTimersByTimeAsync(FIRST_RETRY_DELAY)
    await failToFind(OFFLINE)
    await jest.advanceTimersByTimeAsync(2 * FIRST_RETRY_DELAY)
    expect(readCount()).toBe(2)
    await find(2, { title: "B" })
    expect(requests).toHaveLength(1)
    expect(store.getState().progress).toBe("saved")
  })

  it("does not create a second time until it is told to", async () => {
    const { store, requests, pause, fail, accept } = open()
    store.open()
    store.change({ title: "A" })
    await pause()
    await fail(0, LOST)
    expect(store.getState().failure).toEqual({ reason: "maybe_created" })
    store.change({ title: "Ab" })
    store.retry()
    await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
    expect(await store.finish()).toBe(false)
    expect(requests).toHaveLength(1)

    void store.createAgain()
    expect(requests).toHaveLength(2)
    expect(requests[1]).toMatchObject({
      entry: undefined,
      content: { title: "Ab" },
    })
    await accept(1)
    expect(store.getState().progress).toBe("saved")
  })

  it("creates by itself what was never sent", async () => {
    const { store, requests, pause, fail, accept } = open()
    store.open()
    store.change({ title: "A" })
    await pause()
    await fail(0, OFFLINE)
    store.retry()
    await accept(1)
    expect(requests).toHaveLength(2)
    expect(store.getState().progress).toBe("saved")
  })
})

describe("DraftStore that was given up", () => {
  it("saves nothing more when the connection comes back", async () => {
    const { store, requests, pause, fail } = open({ title: "A" })
    store.open()
    store.change({ title: "Ab" })
    await pause()
    await fail(0, OFFLINE)
    store.giveUp()
    store.retry()
    await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
    expect(requests).toHaveLength(1)
  })
})

describe("DraftStore after a conflict", () => {
  it("sends nothing more, and goes on from the newer draft", async () => {
    const block = (id: string) => ({ ...HIDDEN.blocks[0], id })
    const { store, requests, pause, fail, accept } = open({
      title: "A",
      slug: "a",
      blocks: [block("b1"), block("b2")],
    })
    const [, second] = store.getState().content.blocks
    store.change({ title: "Mine" })
    await pause()
    await fail(0, { reason: "conflict", savedBy: "Ben" })
    store.change({ slug: "mine" })
    await pause()
    await store.save()
    expect(await store.finish()).toBe(false)
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      content: { title: "Mine", slug: "mine" },
      stored: { title: "A", slug: "a" },
      progress: "failed",
    })

    store.replace({
      id: "e1",
      status: "draft",
      draft: {
        ...EMPTY,
        title: "Theirs",
        blocks: [block("b3"), block("b2")],
        revision: 5,
        saved_by: null,
      },
      medusa_edits: [],
    })
    expect(store.getState()).toMatchObject({
      content: { title: "Theirs", slug: "" },
      progress: "saved",
      failure: undefined,
    })
    expect(store.getState().content.blocks[1].key).toBe(second.key)
    store.change({ title: "Both" })
    await pause()
    expect(requests[1].entry?.draft.revision).toBe(5)
    await accept(1)
    expect(store.getState().progress).toBe("saved")
  })
})

describe("DraftStore while scheduling", () => {
  it("saves first, and is not live afterwards", async () => {
    const { store, accept, schedules, answerSchedule } = open({ title: "A" })
    store.change({ title: "Ab" })
    const scheduled = store.schedule(TIMES)
    expect(store.getState().progress).toBe("scheduling")
    await accept(0)
    expect(schedules[0].entry.draft).toMatchObject({ revision: 2, title: "Ab" })
    await answerSchedule(0)
    expect(await scheduled).toBe(true)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      entry: { status: "draft", scheduled: { revision: 2 } },
    })
  })

  it("says what is wrong, and that nothing was scheduled", async () => {
    const { store, answerSchedule } = open({ title: "A" })
    const scheduled = store.schedule(TIMES)
    await answerSchedule(0, { errors: [refusedAt("slug")] })
    expect(await scheduled).toBe(false)
    expect(store.getState().unpublished?.errors).toEqual([refusedAt("slug")])
  })

  it("looks up what a lost answer said, and sends nothing twice", async () => {
    const { store, schedules, answerSchedule, find } = open({ title: "A" })
    const scheduled = store.schedule(TIMES)
    await answerSchedule(0, { failure: LOST })
    // The server can write the same time in another way.
    const starts_at = "2027-01-18T09:00:00+02:00"
    await find(1, { title: "A" }, undefined, "draft", [], {
      revision: 1,
      starts_at,
      ends_at: null,
    })
    expect(await scheduled).toBe(true)
    expect(schedules).toHaveLength(1)
    expect(store.getState().failure).toBeUndefined()
  })

  it("has failed when a lost one was not kept, or only an older one", async () => {
    const { store, answerSchedule, find } = open({ title: "A" })
    const scheduled = store.schedule(TIMES)
    await answerSchedule(0, { failure: LOST })
    await find(1, { title: "A" }, undefined, "draft", [], {
      revision: 1,
      starts_at: TIMES.starts_at,
      ends_at: "2027-01-19T07:00:00.000Z",
    })
    expect(await scheduled).toBe(false)
    expect(store.getState()).toMatchObject({
      failure: LOST,
      failed: "schedule",
    })
  })

  it("takes the news of an entry, and keeps what is being typed", async () => {
    const { store, schedules } = open({ title: "A" })
    store.change({ title: "Ab" })
    store.takeNews({
      id: "e1",
      status: "published",
      draft: { ...EMPTY, title: "A", revision: 1, saved_by: null },
      medusa_edits: [],
    })
    expect(store.getState()).toMatchObject({
      progress: "saving",
      entry: { status: "published" },
      content: { title: "Ab" },
    })
    expect(schedules).toHaveLength(0)
  })

  it("does not take a newer draft for live because of older news", async () => {
    const { store, accept } = open({ title: "A" })
    store.change({ title: "Ab" })
    void store.save()
    await accept(0)
    store.takeNews({
      id: "e1",
      status: "published",
      draft: { ...EMPTY, title: "A", revision: 1, saved_by: null },
      medusa_edits: [],
    })
    expect(store.getState()).toMatchObject({
      entry: { status: "changed", draft: { revision: 2 } },
      content: { title: "Ab" },
    })
  })
})

describe("DraftStore while publishing", () => {
  const conflict = { reason: "conflict", savedBy: "Ben" } as const
  const inUse = (path: string): ContentError => ({
    path,
    code: "slug_in_use",
    message: "",
  })

  it("saves first what was typed a moment ago, and publishes that revision", async () => {
    const { store, requests, accept, publishes, answerPublish } = open({
      ...HIDDEN,
      title: "A",
    })
    store.change({ title: "Ab" })
    const published = store.publish()
    expect(store.getState().progress).toBe("publishing")
    expect(requests).toHaveLength(1)
    expect(publishes).toHaveLength(0)
    await accept(0)
    expect(publishes[0].entry.draft).toMatchObject({ revision: 2, title: "Ab" })
    expect(store.isUnsaved()).toBe(true)

    // The draft in the answer is what it goes on from.
    const { entry } = publishes[0]
    await answerPublish(0, {
      entry: {
        ...entry,
        status: "published",
        draft: { ...entry.draft, translations: {} },
      },
    })
    await published
    expect(store.getState()).toMatchObject({
      progress: "live",
      entry: { status: "published" },
      content: { title: "Ab", translations: {} },
    })
    expect(store.isUnsaved()).toBe(false)
    store.change({ title: "Abc" })
    expect(store.getState().progress).toBe("saving")
  })

  it("takes over what the publish adds, beside what is typed meanwhile", async () => {
    const { store, answerPublish, publishes } = open({ title: "A" })
    void store.publish()
    await jest.advanceTimersByTimeAsync(0)
    store.change({ title: "Ab" }, true)
    const { entry } = publishes[0]
    await answerPublish(0, {
      entry: {
        ...entry,
        status: "published",
        draft: {
          ...entry.draft,
          fields: { ...entry.draft.fields, seo_title: "Added" },
        },
      },
    })
    expect(store.getState().content).toMatchObject({
      title: "Ab",
      fields: { seo_title: "Added" },
    })
    expect(store.getState().stored).toMatchObject({
      title: "A",
      fields: { seo_title: "Added" },
    })
  })

  it("has what a publish added also when its answer was lost", async () => {
    const { store, answerPublish, find } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, { failure: LOST })
    const fields = { seo_title: "Added", hide_from_search: false }
    await find(1, { title: "A", fields }, undefined, "published")
    expect(store.getState()).toMatchObject({
      progress: "live",
      content: { title: "A", fields },
      stored: { title: "A", fields },
    })
  })

  it("creates a new entry first, and publishes once", async () => {
    const { store, requests, accept, publishes, answerPublish } = open()
    store.change({ title: "A" })
    void store.publish()
    void store.publish()
    await accept(0)
    await answerPublish(0)
    expect(requests).toHaveLength(1)
    expect(publishes).toHaveLength(1)
    expect(store.getState().progress).toBe("live")
  })

  it.each([
    ["is refused", { errors: [refusedAt("slug")] }, "incomplete"],
    ["cannot be sent", { failure: OFFLINE }, "failed"],
    ["is based on an older draft", { failure: conflict }, "failed"],
  ])("does not publish when the save %s", async (_name, answer, progress) => {
    const { store, requests, publishes } = open({ title: "A" })
    store.change({ slug: "No!" })
    void store.publish()
    requests[0].answer(answer)
    await jest.advanceTimersByTimeAsync(0)
    expect(publishes).toHaveLength(0)
    expect(store.getState()).toMatchObject({ progress, failed: "save" })
  })

  it("keeps what is refused, until the next save says that it is solved", async () => {
    const { store, pause, accept, answerPublish } = open({ slug: "a" })
    void store.publish()
    const required = { ...inUse("title"), code: "required" as const }
    const errors = [required, inUse("slug"), inUse("translations.de-DE.slug")]
    await answerPublish(0, { errors })
    expect(store.getState()).toMatchObject({
      progress: "saved",
      unpublished: { errors, content: { slug: "a" } },
      failure: undefined,
    })

    store.change({ sales_channel_ids: ["sc_1"] })
    await pause()
    await accept(0, {}, [inUse("translations.de-DE.slug")])
    expect(store.getState().unpublished?.errors).toEqual([
      required,
      inUse("translations.de-DE.slug"),
    ])
    expect(store.getState().warnings).toHaveLength(1)

    void store.publish()
    await answerPublish(1)
    expect(store.getState()).toMatchObject({
      progress: "live",
      unpublished: undefined,
      warnings: [],
    })
  })

  it("takes over who has an address now, and in which channels", async () => {
    const { store, pause, accept, answerPublish } = open({ slug: "a" })
    void store.publish()
    const usedBy = (title: string, sales_channel_ids: string[] | null) => ({
      ...inUse("slug"),
      used_by: { title, sales_channel_ids },
    })
    await answerPublish(0, { errors: [usedBy("Team", null)] })
    store.change({ sales_channel_ids: ["sc_1"] })
    await pause()
    await accept(0, {}, [usedBy("Shop", ["sc_1"])])
    expect(store.getState().unpublished?.errors).toEqual([
      usedBy("Shop", ["sc_1"]),
    ])
  })

  it("knows whether the last publish made it live, also after a change", async () => {
    const { store, publishes, answerPublish } = open({ title: "A" })
    expect(store.didSucceed()).toBe(false)
    void store.publish()
    await jest.advanceTimersByTimeAsync(0)
    expect(publishes).toHaveLength(1)
    expect(store.isBusy()).toBe(true)
    store.change({ title: "Ab" })
    await answerPublish(0)
    expect(store.isBusy()).toBe(false)
    expect(store.didSucceed()).toBe(true)
    expect(store.isUnsaved()).toBe(true)
  })

  it.each([
    ["it is refused", { errors: [inUse("slug")] }],
    ["the login has ended", { failure: { reason: "signed_out" } as const }],
    ["the answer is lost", { failure: OFFLINE }],
  ])("knows that it is not live when %s", async (_name, answer) => {
    const { store, answerPublish } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, answer)
    expect(store.isBusy()).toBe(false)
    expect(store.didSucceed()).toBe(false)
  })

  it("saves what is changed during the publish, after it", async () => {
    const { store, requests, pause, accept, publishes, answerPublish } = open({
      title: "A",
    })
    void store.publish()
    await pause()
    expect(publishes).toHaveLength(1)
    store.change({ title: "Ab" })
    await pause()
    expect(requests).toHaveLength(0)
    await answerPublish(0)
    expect(requests[0].content.title).toBe("Ab")
    expect(requests[0].entry?.status).toBe("published")
    await accept(0)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      entry: { status: "changed" },
    })
  })

  it("stops when someone else saved, with nothing left to save", async () => {
    const { store, publishes, answerPublish, find } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, { failure: conflict })
    await find(2, { title: "Theirs" }, "Ben")
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: conflict,
      failed: "publish",
    })
    expect(store.isUnsaved()).toBe(false)
    await store.publish()
    expect(publishes).toHaveLength(1)

    // Nothing is saved from here on.
    store.change({ title: "Mine" })
    expect(store.getState()).toMatchObject({ progress: "failed", failed: "save" })
  })

  it("goes on when only the revision of the same draft is newer", async () => {
    const { store, publishes, answerPublish, find } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, { failure: conflict })
    await find(3, { title: "A" }, "Anna")
    expect(publishes[1].entry.draft.revision).toBe(3)
    await answerPublish(1)
    expect(store.getState()).toMatchObject({
      progress: "live",
      failure: undefined,
    })
  })

  it("finds out that it is live when only the answer was lost", async () => {
    const { store, publishes, answerPublish, find } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, { failure: LOST })
    expect(store.getState().progress).toBe("publishing")
    await find(1, { title: "A" }, undefined, "published")
    expect(store.getState()).toMatchObject({
      progress: "live",
      failure: undefined,
      entry: { status: "published" },
    })
    expect(publishes).toHaveLength(1)
  })

  it("does not publish again by itself", async () => {
    const { store, publishes, answerPublish, find } = open({ title: "A" })
    store.open()
    void store.publish()
    await answerPublish(0, { failure: LOST })
    await find(1, { title: "A" })
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: OFFLINE,
      failed: "publish",
    })
    store.retry()
    await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
    expect(publishes).toHaveLength(1)
    expect(store.getState().failure).toEqual(OFFLINE)

    void store.publish()
    await answerPublish(1)
    expect(store.getState().progress).toBe("live")
  })

  it("does not know whether it is live until the connection is back", async () => {
    const test = open({ title: "A" })
    const { store, publishes, answerPublish, failToFind, find } = test
    store.open()
    void store.publish()
    await answerPublish(0, { failure: LOST })
    await failToFind(OFFLINE)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: OFFLINE,
      failed: "maybe_publish",
    })
    expect(store.isUnsaved()).toBe(false)

    // Asked to, it looks first, and does not publish what may be live.
    const again = store.publish()
    await failToFind(OFFLINE)
    await again
    expect(publishes).toHaveLength(1)

    // What is typed since is saved after it is known.
    store.retry()
    store.change({ title: "Ab" })
    await find(1, { title: "A" }, undefined, "published")
    expect(store.getState().entry?.status).toBe("published")
    await test.pause()
    expect(test.requests[0].content.title).toBe("Ab")
    await test.accept(0)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
      entry: { status: "changed" },
    })
  })

  it("has all of a deleted entry to copy", async () => {
    const { store, answerPublish } = open({ title: "A" })
    void store.publish()
    await answerPublish(0, { failure: { reason: "deleted" } })
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failed: "save",
      content: { title: "A" },
      stored: { title: "" },
    })
    expect(store.isUnsaved()).toBe(true)
  })

  it("is waited for when the editor is left", async () => {
    const { store, answerPublish } = open({ title: "A" })
    void store.publish()
    const finished = store.finish()
    await answerPublish(0)
    expect(await finished).toBe(true)
    expect(store.getState().progress).toBe("live")
  })

  it.each([
    ["the connection is lost", OFFLINE],
    ["the login has ended", { reason: "signed_out" } as const],
  ])("still says why it failed when the editor is left and %s", async (_name, failure) => {
    const { store, accept, answerPublish } = open({ title: "A" })
    store.change({ title: "Ab" })
    void store.publish()
    const finished = store.finish()
    await accept(0)
    await answerPublish(0, { failure })
    expect(await finished).toBe(true)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure,
      failed: "publish",
      isBlocked: false,
    })
  })

  it("does not say that text is saved which the failed publish left behind", async () => {
    const { store, publishes, answerPublish } = open({ title: "A" })
    void store.publish()
    const finished = store.finish()
    await jest.advanceTimersByTimeAsync(0)
    expect(publishes).toHaveLength(1)
    store.change({ title: "Ab" })
    await answerPublish(0, { failure: { reason: "signed_out" } })
    expect(await finished).toBe(false)
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "signed_out" },
      failed: "publish",
      isBlocked: true,
    })
  })

  describe("whose answer is lost", () => {
    /** With text that was typed after it, and is about to be saved. */
    const typeAfter = async (failure: SaveFailure) => {
      const test = open({ title: "A" })
      test.store.open()
      void test.store.publish()
      await test.answerPublish(0, { failure: LOST })
      await test.failToFind(failure)
      test.store.change({ title: "Ab" })
      expect(test.store.getState().progress).toBe("saving")
      await test.pause()
      return test
    }

    it.each([OFFLINE, { reason: "signed_out" } as const])(
      "says that text typed later is not saved while nobody can read: %j",
      async (failure) => {
        const { store, requests, publishes, failToFind, find, accept } =
          await typeAfter(failure)
        await failToFind(failure)
        const blocked = {
          progress: "failed",
          failure,
          failed: "maybe_publish",
          isBlocked: true,
        }
        expect(store.getState()).toMatchObject(blocked)
        expect(store.isUnsaved()).toBe(true)
        expect(requests).toHaveLength(0)
        // It does not change with each time that it is tried again.
        store.retry()
        expect(store.getState()).toMatchObject(blocked)

        void store.save()
        await find(1, { title: "A" }, undefined, "published")
        expect(store.getState().entry?.status).toBe("published")
        await accept(0)
        expect(store.getState()).toMatchObject({
          progress: "saved",
          failure: undefined,
          isBlocked: false,
          entry: { status: "changed" },
        })
        expect(publishes).toHaveLength(1)
      }
    )

    it("saves text typed later when it is not live, and says so after that", async () => {
      const { store, requests, publishes, find, fail, accept } =
        await typeAfter(OFFLINE)
      await find(1, { title: "A" })
      expect(requests).toHaveLength(1)
      expect(store.getState().progress).toBe("saving")
      await fail(0, OFFLINE)
      expect(store.getState()).toMatchObject({
        progress: "failed",
        failed: "save",
        isBlocked: true,
      })

      void store.save()
      await accept(1)
      expect(store.getState()).toMatchObject({
        progress: "saved",
        failure: OFFLINE,
        failed: "publish",
        isBlocked: false,
        entry: { status: "draft" },
      })
      expect(publishes).toHaveLength(1)

      // It can be looked at before it is published again.
      expect(await store.prepare()).toBe(true)
      expect(store.getState().failure).toBeUndefined()
      expect(requests).toHaveLength(2)
      expect(publishes).toHaveLength(1)
    })
  })
})

describe("DraftStore while restoring a version", () => {
  const OLD = { title: "Old", slug: "old" }

  it("saves first, takes the version over with its warnings, and starts to undo again", async () => {
    const test = open({ title: "A" })
    const { store, requests, accept, restores, answerRestore } = test
    store.change({ title: "Ab" })
    const restored = store.restore(3)
    expect(store.isBusy()).toBe(true)
    expect(store.getState()).toMatchObject({
      progress: "restoring",
      isRestoring: true,
      restored: undefined,
    })
    expect(requests).toHaveLength(1)
    expect(restores).toHaveLength(0)
    await accept(0)
    expect(restores[0]).toMatchObject({
      number: 3,
      entry: { draft: { revision: 2, title: "Ab" } },
    })
    const warning: ContentError = {
      path: "fields.seo_image",
      code: "unknown_image",
      message: "",
    }
    restores[0].answer({
      entry: {
        ...restores[0].entry,
        draft: { ...EMPTY, ...OLD, revision: 3, saved_by: null },
      },
      warnings: [warning],
    })
    await restored
    expect(store.getState()).toMatchObject({
      content: OLD,
      stored: OLD,
      warnings: [warning],
      progress: "saved",
      failure: undefined,
      failed: "save",
      isRestoring: false,
      restored: { number: 3 },
      canUndo: false,
      canRedo: false,
    })
    expect(store.didSucceed()).toBe(true)

    // The next save is based on it, and can be undone up to it.
    store.change({ title: "Older" })
    await test.pause()
    expect(requests[1].entry?.draft.revision).toBe(3)
    store.undo()
    expect(store.getState().content.title).toBe("Old")
    expect(store.getState().canUndo).toBe(false)

    // The same one again is another time.
    const { restored: before } = store.getState()
    void store.restore(3)
    await accept(1)
    await accept(2)
    await answerRestore(1, OLD)
    expect(store.getState().restored).toEqual(before)
    expect(store.getState().restored).not.toBe(before)
  })

  it("restores nothing when what is on the screen cannot be saved", async () => {
    const { store, restores, refuse, fail } = open({ slug: "a" })
    store.change({ slug: "b" })
    let settled = store.settle()
    await refuse(0, "slug")
    expect(await settled).toBe(false)
    await store.restore(1)
    expect(store.didSucceed()).toBe(false)

    store.change({ slug: "c" })
    const restored = store.restore(1)
    await fail(1, OFFLINE)
    await restored
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failed: "save",
      failure: OFFLINE,
      isRestoring: false,
    })
    expect(restores).toHaveLength(0)
  })

  it.each([
    ["it is refused", { errors: [refusedAt("")] }, "refused"],
    ["the login has ended", { failure: { reason: "signed_out" } as const }, "signed_out"],
    ["it was never sent", { failure: OFFLINE }, "no_answer"],
  ])("leaves the draft as it is when %s", async (_name, answer, reason) => {
    const { store, restores, answerRestore, readCount } = open({ title: "A" })
    void store.restore(1)
    await answerRestore(0, {}, answer)
    expect(store.getState()).toMatchObject({
      content: { title: "A" },
      progress: "saved",
      failure: { reason },
      failed: "restore",
      isRestoring: false,
      isBlocked: false,
      restored: undefined,
    })
    expect(store.isUnsaved()).toBe(false)
    expect(store.didSucceed()).toBe(false)
    expect(readCount()).toBe(0)
    // Not again by itself.
    store.open()
    store.retry()
    await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
    expect(restores).toHaveLength(1)

    expect(await store.settle()).toBe(true)
    void store.restore(1)
    await answerRestore(1, OLD)
    expect(store.getState()).toMatchObject({ content: OLD, failure: undefined })
  })

  it("stops when someone else saved, with nothing to copy", async () => {
    const { store, restores, answerRestore, find, findVersion } = open({
      title: "A",
    })
    void store.restore(1)
    const failure = { reason: "conflict", savedBy: "Ann" } as const
    await answerRestore(0, {}, { failure })
    await find(5, { title: "Theirs" }, "Ann")
    await find(5, { title: "Theirs" }, "Ann")
    await findVersion(OLD)
    expect(store.getState()).toMatchObject({
      content: { title: "A" },
      progress: "saved",
      failure,
      failed: "restore",
      isRestoring: false,
    })
    expect(await store.settle()).toBe(false)
    await store.restore(1)
    expect(restores).toHaveLength(1)
  })

  it("goes on when only the revision of the same draft is newer", async () => {
    const { store, restores, answerRestore, find } = open({ title: "A" })
    void store.restore(1)
    await answerRestore(0, {}, { failure: { reason: "conflict", savedBy: null } })
    await find(5, { title: "A" })
    expect(restores[1].entry.draft.revision).toBe(5)
    await answerRestore(1, OLD)
    expect(store.getState()).toMatchObject({
      content: OLD,
      restored: { number: 1 },
      failure: undefined,
    })
  })

  it("has all of a deleted entry to copy", async () => {
    const { store, answerRestore } = open({ title: "A" })
    void store.restore(1)
    await answerRestore(0, {}, { failure: { reason: "deleted" } })
    expect(store.getState()).toMatchObject({
      failed: "save",
      content: { title: "A" },
      stored: { title: "" },
      isRestoring: false,
    })
  })

  it("is waited for when the editor is left", async () => {
    const { store, answerRestore } = open({ title: "A" })
    void store.restore(1)
    expect(store.isUnsaved()).toBe(true)
    const finished = store.finish()
    await answerRestore(0, OLD)
    expect(await finished).toBe(true)
    expect(store.didSucceed()).toBe(true)
  })

  describe("whose answer is lost", () => {
    const lose = async (
      draft: Partial<DraftContent> = { title: "A" },
      withEveryField?: (content: DraftContent) => DraftContent
    ) => {
      const test = open(draft, withEveryField)
      test.store.open()
      void test.store.restore(1)
      await test.answerRestore(0, {}, { failure: LOST })
      return test
    }

    it("finds out that it is restored, although the version settled something in Medusa", async () => {
      const of = (more: object) => ({
        ...OLD,
        translations: {
          "de-DE": {
            is_enabled: true,
            slug: "",
            fields: { seo_title: { value: "T", original: "", ...more } },
          },
        },
      })
      const { store, find, findVersion } = await lose()
      expect(store.getState().isRestoring).toBe(true)
      await find(2, of({}))
      await findVersion(of({ replaces: "In Medusa" }))
      expect(store.getState()).toMatchObject({
        content: OLD,
        progress: "saved",
        failure: undefined,
        isRestoring: false,
        restored: { number: 1 },
      })
      expect(store.didSucceed()).toBe(true)
    })

    it.each([
      ["never arrived", 1],
      ["was undone by the server", 3],
    ])("says that it is not restored when it %s", async (_name, revision) => {
      const { store, find, findVersion, restores, answerRestore } = await lose()
      await find(revision, { title: "A" })
      if (revision > 1) {
        await findVersion(OLD)
      }
      expect(store.getState()).toMatchObject({
        content: { title: "A" },
        failure: OFFLINE,
        failed: "restore",
        isRestoring: false,
        restored: undefined,
      })
      await jest.advanceTimersByTimeAsync(LAST_RETRY_DELAY)
      expect(restores).toHaveLength(1)
      void store.restore(1)
      await answerRestore(1, OLD)
      expect(restores[1].entry.draft.revision).toBe(revision)
      expect(store.getState().content).toMatchObject(OLD)
    })

    it("does not know it until the connection is back, and changes nothing until then", async () => {
      const { store, failToFind, find, findVersion, restores, readCount } =
        await lose()
      await failToFind(OFFLINE)
      const unknown = {
        content: { title: "A" },
        failure: OFFLINE,
        failed: "maybe_restore",
        isRestoring: true,
        progress: "saved",
      }
      expect(store.getState()).toMatchObject(unknown)
      expect(store.isBusy()).toBe(false)

      // By itself, and when it is told to.
      await jest.advanceTimersByTimeAsync(FIRST_RETRY_DELAY)
      expect(readCount()).toBe(2)
      await failToFind(OFFLINE)
      expect(store.getState()).toMatchObject(unknown)
      let settled = store.settle()
      await failToFind(OFFLINE)
      expect(await settled).toBe(false)
      const prepared = store.prepare()
      await find(2, OLD)
      await findVersion(undefined)
      expect(await prepared).toBe(false)
      expect(store.getState()).toMatchObject(unknown)

      store.retry()
      await find(2, OLD)
      await findVersion(OLD)
      expect(store.getState()).toMatchObject({
        content: OLD,
        failure: undefined,
        isRestoring: false,
        restored: { number: 1 },
      })
      settled = store.settle()
      expect(await settled).toBe(true)
      expect(restores).toHaveLength(1)
    })

    describe("and whose version is older than some fields", () => {
      const side = {
        ...text("side"),
        kind: "select" as const,
        options: ["left", "right"].map((value) => ({ value, label: value })),
      }
      const limit = {
        ...text("limit"),
        kind: "number" as const,
        min: 1,
        max: 9,
        default: 4,
      }
      const type: DefinitionDescription = {
        ...FAQ,
        type: "page",
        fields: [side, limit],
      }
      const faq: DefinitionDescription = {
        ...FAQ,
        fields: [
          side,
          limit,
          {
            ...text("questions"),
            kind: "list",
            fields: [text("question"), side, limit],
          },
        ],
      }
      const of = (
        own: DraftContent["fields"],
        ofBlock: DraftContent["fields"],
        ofItem: DraftContent["fields"]
      ): Partial<DraftContent> => ({
        ...OLD,
        fields: own,
        blocks: [
          {
            id: "b1",
            type: "faq",
            locales: null,
            translations: {},
            fields: {
              ...ofBlock,
              questions: [
                {
                  id: "i1",
                  fields: { question: "Why?", ...ofItem },
                  translations: {},
                },
              ],
            },
          },
        ],
      })
      const filled = { side: "left", limit: 4 }
      const restore = async (stored: Partial<DraftContent>) => {
        const test = await lose({ title: "A" }, (content) =>
          withEveryField(content, type, [faq])
        )
        await test.find(2, stored, "Me")
        await test.findVersion(of({}, {}, {}))
        return test.store.getState()
      }

      it("knows it with the empty values that the server filled in", async () => {
        expect(await restore(of(filled, filled, filled))).toMatchObject({
          content: OLD,
          failure: undefined,
          restored: { number: 1 },
        })
      })

      it.each([
        ["a choice of the page", of({ ...filled, side: "right" }, filled, filled)],
        ["a number of a block", of(filled, { ...filled, limit: 5 }, filled)],
        ["a choice of an item", of(filled, filled, { ...filled, side: "right" })],
      ])("sees that someone changed %s", async (_name, stored) => {
        expect(await restore(stored)).toMatchObject({
          content: { title: "A" },
          failure: { reason: "conflict", savedBy: "Me" },
          failed: "restore",
          restored: undefined,
        })
      })
    })

    it("tells of someone else's save, and of a page that is gone", async () => {
      const one = await lose()
      await one.find(4, { title: "Theirs" }, "Ann")
      await one.findVersion(OLD)
      expect(one.store.getState()).toMatchObject({
        content: { title: "A" },
        failure: { reason: "conflict", savedBy: "Ann" },
        failed: "restore",
        isRestoring: false,
      })

      const other = await lose()
      await other.failToFind({ reason: "deleted" })
      expect(other.store.getState()).toMatchObject({
        content: { title: "A" },
        stored: { title: "" },
        failure: { reason: "deleted" },
        isRestoring: false,
      })
    })

    it("knows an earlier restore that arrived late", async () => {
      const { store, find, findVersion, restores, answerRestore } = await lose()
      await find(1, { title: "A" })
      void store.restore(1)
      await answerRestore(1, {}, { failure: { reason: "conflict", savedBy: "Me" } })
      await find(2, OLD, "Me")
      await find(2, OLD, "Me")
      await findVersion(OLD)
      expect(store.getState()).toMatchObject({
        content: OLD,
        failure: undefined,
        restored: { number: 1 },
      })
      expect(restores).toHaveLength(2)
    })
  })
})

describe("DraftStore with blocks", () => {
  const hero = (heading: string, id?: string) => ({
    ...(id !== undefined && { id }),
    type: "hero",
    locales: null,
    fields: { heading, link: "" },
    translations: {},
  })
  /** As the server does: each new block gets an id. */
  const withIds = (content: DraftContent) => ({
    blocks: content.blocks.map((block, index) => ({
      ...block,
      id: block.id ?? `new${index}`,
      fields: { ...block.fields, link: block.fields.link ?? "" },
    })),
  })
  const headings = (blocks: { fields: object }[]) =>
    blocks.map(({ fields }) => (fields as { heading: string }).heading)
  const shown = (store: DraftStore<Entry>) => store.getState().content.blocks
  const add = (store: DraftStore<Entry>, block: EditedBlock) =>
    store.changeBlocks((blocks) => [...blocks, block])

  it("gives a new block its id, and keeps its key and what was typed meanwhile", async () => {
    const { store, requests, pause, accept } = open()
    const block = withKey(hero(""))
    add(store, block)
    await pause()
    expect(requests[0].content.blocks).toEqual([hero("")])
    store.change({ [blockFieldPath(block.key, "heading")]: "Typed" })
    await accept(0, withIds(requests[0].content))
    expect(shown(store)).toEqual([{ ...hero("Typed", "new0"), key: block.key }])

    await pause()
    expect(requests[1].content.blocks).toEqual([hero("Typed", "new0")])
    await accept(1)
    expect(store.getState().progress).toBe("saved")
    expect(requests).toHaveLength(2)
  })

  it("saves the languages of a block, also those chosen while a save was on its way", async () => {
    const { store, requests, pause, accept, refuse } = open({
      blocks: [hero("A", "a"), hero("B", "b")],
    })
    const [a, b] = shown(store)
    store.change({ [blockLocalesPath(a.key)]: ["original"] })
    await pause()
    expect(requests[0].content.blocks).toEqual([
      { ...hero("A", "a"), locales: ["original"] },
      hero("B", "b"),
    ])
    store.change({ [blockLocalesPath(a.key)]: ["original", "lv-LV"] })
    store.change({ [blockLocalesPath(b.key)]: ["lv-LV"] })
    await accept(0)
    expect(shown(store).map(({ locales }) => locales)).toEqual([
      ["original", "lv-LV"],
      ["lv-LV"],
    ])
    await pause()
    expect(requests[1].content.blocks).toEqual([
      { ...hero("A", "a"), locales: ["original", "lv-LV"] },
      { ...hero("B", "b"), locales: ["lv-LV"] },
    ])
    await accept(1)
    expect(store.getState().progress).toBe("saved")

    // All again, and with a change that is refused beside it.
    store.change({
      [blockLocalesPath(a.key)]: null,
      [blockLocalesPath(b.key)]: ["?"],
    })
    await pause()
    await refuse(2, "blocks.b.locales")
    expect(requests[3].content.blocks).toEqual([
      hero("A", "a"),
      { ...hero("B", "b"), locales: ["lv-LV"] },
    ])
    await accept(3)
    expect(store.getState().progress).toBe("incomplete")
    expect(requests).toHaveLength(4)
  })

  it("sends products that were all taken out while a save was on its way", async () => {
    const grid = (heading: string, ...products: string[]) => ({
      ...hero(heading, "g"),
      fields: { heading, products },
    })
    const { store, requests, pause, accept } = open({
      blocks: [grid("A", "prod_1", "prod_2")],
    })
    const path = (name: string) => blockFieldPath(shown(store)[0].key, name)
    store.change({ [path("heading")]: "B" })
    await pause()
    store.change({ [path("products")]: [] })
    await accept(0)
    expect(store.isUnsaved()).toBe(true)
    await pause()
    expect(requests.map(({ content }) => content.blocks)).toEqual([
      [grid("B", "prod_1", "prod_2")],
      [grid("B")],
    ])
    await accept(1)
    expect(store.getState().progress).toBe("saved")
  })

  const item = (question: string, id?: string, link = "") => ({
    ...(id !== undefined && { id }),
    fields: { question, link },
    translations: {},
  })
  const faqWith = (...questions: ReturnType<typeof item>[]) => ({
    ...hero("Help", "a"),
    type: "faq",
    fields: { heading: "Help", questions },
  })
  /** The items of the first block. */
  const shownItems = (store: DraftStore<Entry>) =>
    itemsOf(shown(store)[0], "questions")
  const changeItems = (
    store: DraftStore<Entry>,
    change: (items: EditedItem[]) => EditedItem[]
  ) =>
    store.changeBlocks(([faq, ...others]) => [
      withItems(faq, "questions", change(itemsOf(faq, "questions"))),
      ...others,
    ])
  const inItem = (store: DraftStore<Entry>, { key }: EditedItem, name: string) =>
    itemFieldPath(blockFieldPath(shown(store)[0].key, "questions"), key, name)

  it("gives a new item its id, and keeps its key, its place and what is typed", async () => {
    const { store, requests, pause, accept } = open({
      blocks: [faqWith(item("A", "q1"), item("B", "q2"))],
    })
    const added = withNewKey(item(""))
    changeItems(store, (items) => [...items, added])
    await pause()
    expect(requests[0].content.blocks).toEqual([
      faqWith(item("A", "q1"), item("B", "q2"), item("")),
    ])
    // Typed, moved and removed while the answer is on its way.
    store.change({ [inItem(store, added, "question")]: "C" })
    changeItems(store, (items) => moved(items, added.key, -1))
    changeItems(store, ([, ...items]) => items)
    await accept(0, {
      blocks: [faqWith(item("A", "q1"), item("B", "q2"), item("", "q3"))],
    })
    expect(shownItems(store)).toMatchObject([
      { ...item("C", "q3"), key: added.key },
      item("B", "q2"),
    ])

    await pause()
    expect(requests[1].content.blocks).toEqual([
      faqWith(item("C", "q3"), item("B", "q2")),
    ])
    await accept(1)
    expect(store.getState().progress).toBe("saved")
    expect(requests).toHaveLength(2)
  })

  it("does not save the move of an item that was undone", async () => {
    const { store, requests, pause } = open({
      blocks: [faqWith(item("A", "q1"), item("B", "q2"))],
    })
    const [a] = shownItems(store)
    changeItems(store, (items) => moved(items, a.key, 1))
    expect(store.isUnsaved()).toBe(true)
    changeItems(store, (items) => moved(items, a.key, -1))
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("saves the rest without a refused value of an item, by id and by position", async () => {
    const { store, requests, pause, accept, refuse } = open({
      blocks: [faqWith(item("A", "q1", "/old"))],
    })
    const [a] = shownItems(store)
    const added = withNewKey(item("B", undefined, "no"))
    changeItems(store, (items) => [...items, added])
    store.change({
      [inItem(store, a, "question")]: "Aa",
      [inItem(store, a, "link")]: "bad",
    })
    await pause()
    await refuse(
      0,
      "blocks.a.fields.questions.q1.fields.link",
      "blocks.a.fields.questions.1.fields.link"
    )
    const [sent] = requests[1].content.blocks
    expect(sent.fields.questions).toEqual([
      item("Aa", "q1", "/old"),
      { ...item("B"), fields: { question: "B" } },
    ])
    await accept(1, {
      blocks: [faqWith(item("Aa", "q1", "/old"), item("B", "q2"))],
    })
    expect(shownItems(store)).toMatchObject([
      item("Aa", "q1", "bad"),
      item("B", "q2", "no"),
    ])
    expect(store.getState().progress).toBe("incomplete")
    expect(Object.keys(store.getState().refused)).toEqual([
      inItem(store, a, "link"),
      inItem(store, added, "link"),
    ])

    changeItems(store, () => [])
    expect(store.getState().refused).toEqual({})
  })

  it("fails when a list as a whole is refused", async () => {
    const { store, requests, pause, refuse } = open({ blocks: [faqWith()] })
    changeItems(store, () => [withNewKey(item("A"))])
    await pause()
    const path = "blocks.a.fields.questions"
    await refuse(0, path)
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "refused", error: refusedAt(path) },
    })
  })

  it("keeps the keys of the same items in a newer draft", async () => {
    const { store } = open({
      blocks: [faqWith(item("A", "q1"), item("B", "q2"))],
    })
    const [a, b] = shownItems(store)
    changeItems(store, (items) => [withNewKey(item("Mine")), ...items])
    store.replace({
      id: "e1",
      status: "draft",
      draft: {
        ...EMPTY,
        blocks: [faqWith(item("New", "q3"), item("Bb", "q2"), item("A", "q1"))],
        revision: 5,
        saved_by: null,
      },
      medusa_edits: [],
    })
    const [added, ...others] = shownItems(store)
    expect(others).toEqual([
      { ...item("Bb", "q2"), key: b.key },
      { ...item("A", "q1"), key: a.key },
    ])
    expect([a.key, b.key, undefined]).not.toContain(added.key)
    expect(store.isUnsaved()).toBe(false)
  })

  it("copies a block with its items, which get ids of their own", async () => {
    const faq = (heading: string, ids: { id?: string; items: string[] }) => ({
      ...hero(heading, ids.id),
      type: "faq",
      fields: {
        heading,
        questions: ids.items.map((id) => item("Why?", id || undefined)),
      },
    })
    const stored = faq("Help", { id: "a", items: ["q1", "q2"] })
    const { store, requests, pause, accept } = open({ blocks: [stored] })
    const [block] = shown(store)
    store.changeBlocks(() => [block, copyOf(block, FAQ, block)])
    store.change({ [blockFieldPath(block.key, "heading")]: "More help" })
    await pause()
    expect(requests[0].content.blocks).toEqual([
      faq("More help", { id: "a", items: ["q1", "q2"] }),
      faq("Help", { items: ["", ""] }),
    ])
    const [, { key }] = shown(store)
    store.change({ [blockFieldPath(key, "heading")]: "Copy" })
    const copy = faq("Help", { id: "b", items: ["q3", "q4"] })
    await accept(0, { blocks: [requests[0].content.blocks[0], copy] })

    await pause()
    expect(requests[1].content.blocks[1]).toEqual(
      faq("Copy", { id: "b", items: ["q3", "q4"] })
    )
    await accept(1)
    expect(store.getState().progress).toBe("saved")
    expect(requests).toHaveLength(2)
  })

  it("knows its own copy of a block with a value that no longer fits", async () => {
    const GRID: DefinitionDescription = {
      ...FAQ,
      type: "grid",
      fields: [
        {
          ...text("source"),
          kind: "select",
          translatable: false,
          options: [{ value: "chosen", label: "Chosen" }],
        },
      ],
    }
    const grid = (source: string, id: string) => ({
      ...hero("", id),
      type: "grid",
      fields: { source },
    })
    const { store, pause, fail, find } = open({ blocks: [grid("newest", "a")] })
    const [block] = shown(store)
    store.changeBlocks(() => [block, copyOf(block, GRID, block)])
    await pause()
    await fail(0, LOST)
    const save = store.save()
    await find(2, { blocks: [grid("newest", "a"), grid("chosen", "b")] })
    await save
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
    })
  })

  it("shows a refused value of an item where the list had another kind before", async () => {
    const { store, requests, pause, accept, refuse } = open({
      blocks: [
        {
          ...hero("", "a"),
          type: "faq",
          fields: { heading: "Help", questions: "Old text" },
        },
      ],
    })
    const added = withNewKey(item("A", undefined, "bad"))
    changeItems(store, () => [added])
    await pause()
    await refuse(0, "blocks.a.fields.questions.0.fields.link")
    expect(requests[1].content.blocks[0].fields.questions).toEqual([
      { ...item("A"), fields: { question: "A" } },
    ])
    await accept(1, { blocks: [faqWith(item("A", "q1"))] })
    expect(shownItems(store)).toMatchObject([item("A", "q1", "bad")])
    expect(store.getState().progress).toBe("incomplete")
    expect(Object.keys(store.getState().refused)).toEqual([
      inItem(store, added, "link"),
    ])
  })

  it("keeps the order, a new block and a removal from during a save", async () => {
    const { store, requests, pause, accept } = open({
      blocks: [hero("A", "a"), hero("B", "b"), hero("C", "c")],
    })
    const [a, , c] = shown(store)
    store.change({ title: "T" })
    await pause()
    store.changeBlocks((blocks) => moved(blocks, a.key, 1))
    store.changeBlocks((blocks) => blocks.filter(({ key }) => key !== c.key))
    add(store, withKey(hero("D")))
    await accept(0)
    expect(headings(shown(store))).toEqual(["B", "A", "D"])
    await pause()
    expect(requests[1].content.blocks).toEqual([
      hero("B", "b"),
      hero("A", "a"),
      hero("D"),
    ])
    await accept(1, withIds(requests[1].content))
    expect(requests).toHaveLength(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("removes a new block also when the save that stores it is under way", async () => {
    const { store, requests, pause, accept } = open({ title: "A" })
    const block = withKey(hero("New"))
    add(store, block)
    await pause()
    store.changeBlocks(() => [])
    expect(store.isUnsaved()).toBe(true)
    await accept(0, withIds(requests[0].content))
    expect(shown(store)).toEqual([])
    await pause()
    expect(requests[1].content.blocks).toEqual([])
  })

  it("does not save a move that was undone", async () => {
    const { store, requests, pause } = open({
      blocks: [hero("A", "a"), hero("B", "b")],
    })
    const [a] = shown(store)
    store.changeBlocks((blocks) => moved(blocks, a.key, 1))
    store.changeBlocks((blocks) => moved(blocks, a.key, -1))
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("saves the rest without a block's refused value, by id and by position", async () => {
    const { store, requests, pause, accept, refuse } = open({
      blocks: [hero("A", "a")],
    })
    const [a] = shown(store)
    const added = withKey({ ...hero("B"), fields: { heading: "B", link: "no" } })
    store.change({
      [blockFieldPath(a.key, "heading")]: "Aa",
      [blockFieldPath(a.key, "link")]: "bad",
    })
    add(store, added)
    await pause()
    await refuse(0, "blocks.a.fields.link", "blocks.1.fields.link")
    expect(requests[1].content.blocks).toEqual([
      hero("Aa", "a"),
      { ...hero("B"), fields: { heading: "B" } },
    ])
    await accept(1, withIds(requests[1].content))
    expect(shown(store)).toMatchObject([
      { id: "a", fields: { heading: "Aa", link: "bad" } },
      { id: "new1", fields: { heading: "B", link: "no" } },
    ])
    expect(store.getState().progress).toBe("incomplete")
    expect(Object.keys(store.getState().refused)).toEqual([
      blockFieldPath(a.key, "link"),
      blockFieldPath(added.key, "link"),
    ])

    // Without the blocks there is nothing left to refuse.
    store.changeBlocks(() => [])
    expect(store.getState().refused).toEqual({})
    await pause()
    await accept(2)
    expect(store.getState().progress).toBe("saved")
  })

  it("fails when a block as a whole is refused", async () => {
    const { store, pause, refuse } = open()
    add(store, withKey(hero("A")))
    await pause()
    await refuse(0, "blocks.0.type")
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "refused", error: refusedAt("blocks.0.type") },
    })
  })
})

describe("DraftStore with translations", () => {
  const DE = "de-DE"
  const TITLE = translationPath("title", DE)
  const SEO = translationPath("fields.seo_title", DE)
  const text = (value: string, original: string, replaces?: string) => ({
    value,
    original,
    ...(replaces !== undefined && { replaces }),
  })
  const german = (parts: object = {}) => ({
    [DE]: { is_enabled: true, slug: "", fields: {}, ...parts },
  })
  const hero = (translations = {}) => ({
    id: "a",
    type: "hero",
    locales: null,
    fields: { heading: "Hello", link: "/shop" },
    translations,
  })
  /** The path of the block's heading or link in German. */
  const inBlock = (store: DraftStore<Entry>, name: string) =>
    translationPath(
      blockFieldPath(store.getState().content.blocks[0].key, name),
      DE
    )

  it("saves a title, a field and a text of a block, each beside its original", async () => {
    const { store, requests, pause, accept } = open({
      title: "About",
      fields: { seo_title: "Us", hide_from_search: false },
      blocks: [hero()],
    })
    store.translate(TITLE, "Über uns")
    store.translate(SEO, "Wir")
    store.translate(inBlock(store, "heading"), "Hallo")
    await pause()
    expect(requests[0].content).toMatchObject({
      translations: german({
        title: text("Über uns", "About"),
        fields: { seo_title: text("Wir", "Us") },
      }),
      blocks: [hero({ [DE]: { heading: text("Hallo", "Hello") } })],
    })
    await accept(0)
    expect(store.getState().progress).toBe("saved")
    expect(requests).toHaveLength(1)
  })

  it("makes a translation up to date by typing in it, or without a change", async () => {
    const { store } = open({
      title: "New",
      translations: german({ title: text("Alt", "Old", "In Medusa") }),
    })
    store.translate(TITLE, "Alt")
    expect(store.getState().content.translations[DE].title).toEqual(
      text("Alt", "New", "In Medusa")
    )
    expect(store.isUnsaved()).toBe(true)
    store.change({ title: "Newer" })
    store.translate(TITLE, "Neuer")
    expect(store.getState().content.translations[DE].title).toEqual(
      text("Neuer", "Newer", "In Medusa")
    )
  })

  it("removes an emptied one, but not one that replaces a text in Medusa", async () => {
    const { store, requests, pause, accept } = open({
      title: "A",
      translations: german({ title: text("X", "A"), fields: { seo_title: text("Y", "") } }),
      blocks: [hero({ [DE]: { heading: text("Hallo", "Hello", "Hi") } })],
    })
    store.translate(TITLE, " ")
    store.translate(SEO, "")
    store.translate(inBlock(store, "heading"), "")
    await pause()
    expect(requests[0].content.translations).toEqual(german())
    expect(requests[0].content.blocks[0].translations).toEqual({
      [DE]: { heading: text("", "Hello", "Hi") },
    })
    await accept(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("settles a text that was edited in Medusa, one way or the other", () => {
    const { store } = open({
      title: "New",
      translations: german({ title: text("Alt", "Old") }),
    })
    const title = () => store.getState().content.translations[DE]?.title
    // What was kept can still be out of date.
    store.keepOver(TITLE, "In Medusa")
    expect(title()).toEqual(text("Alt", "Old", "In Medusa"))
    store.takeOver(TITLE, "In Medusa")
    expect(title()).toEqual(text("In Medusa", "New"))
    store.translate(TITLE, "In Medusa!", "In Medusa")
    expect(title()).toEqual(text("In Medusa!", "New", "In Medusa"))

    // Medusa has none any more, or the draft has none.
    store.takeOver(TITLE, "")
    expect(title()).toBeUndefined()
    store.keepOver(TITLE, "In Medusa")
    expect(title()).toEqual(text("", "New", "In Medusa"))
  })

  it("reads what was edited in Medusa when that stops a publish", async () => {
    const { store, publishes, answerPublish, find, failToFind, readCount } = open({
      title: "A",
      translations: german({ title: text("X", "A") }),
    })
    const edit = { path: TITLE, locale: DE, published: "X", medusa: "Y" }
    const refused = { ...refusedAt(TITLE), code: "changed_in_medusa" as const }
    void store.publish()
    await answerPublish(0, { errors: [refused] })
    expect(store.getState().progress).toBe("publishing")
    // Only that is taken from it, so a newer draft is still a conflict.
    await find(2, { title: "Theirs" }, "Ben", "changed", [edit])
    expect(store.getState()).toMatchObject({
      progress: "saved",
      entry: { medusa_edits: [edit], draft: { revision: 1, title: "A" } },
      content: { title: "A" },
    })

    void store.publish()
    await answerPublish(1, { errors: [refused] })
    await failToFind(OFFLINE)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
      entry: { medusa_edits: null },
    })

    void store.publish()
    await answerPublish(2, { errors: [refusedAt("slug")] })
    expect(publishes).toHaveLength(3)
    expect(readCount()).toBe(2)
  })

  it("does not read over the answer to a save", async () => {
    const { store, pause, accept, find } = open({ title: "A" })
    const reading = store.readEdits()
    store.change({ title: "B" })
    await pause()
    await accept(0)
    const edit = { path: TITLE, locale: DE, published: "X", medusa: "Y" }
    await find(1, { title: "A" }, undefined, "draft", [edit])
    await reading
    expect(store.getState().entry).toMatchObject({
      draft: { revision: 2 },
      medusa_edits: [],
    })
  })

  it("adds no language when nothing was typed in it", async () => {
    const { store, requests, pause } = open({ title: "A" })
    store.translate(TITLE, "")
    store.translate(TITLE, "X")
    store.translate(TITLE, "")
    await pause()
    expect(requests).toHaveLength(0)
    expect(store.getState().progress).toBe("saved")
  })

  it("keeps what is typed or emptied while an answer is on its way", async () => {
    const { store, requests, pause, accept } = open({
      title: "A",
      translations: german({ title: text("X", "A") }),
      blocks: [hero()],
    })
    store.translate(SEO, "S")
    await pause()
    store.translate(TITLE, "")
    store.translate(inBlock(store, "heading"), "Hallo")
    await accept(0)
    const { content } = store.getState()
    expect(content.translations[DE].title).toBeUndefined()
    expect(content.translations[DE].fields.seo_title.value).toBe("S")
    await pause()
    expect(requests[1].content.translations[DE]).not.toHaveProperty("title")
    expect(requests[1].content.blocks[0].translations[DE].heading.value).toBe(
      "Hallo"
    )
  })

  it("saves the rest without a refused one, also in a block without an id", async () => {
    const { store, requests, pause, accept, refuse } = open({ title: "A" })
    const { id: _id, ...block } = hero()
    store.changeBlocks(() => [withKey(block)])
    const link = inBlock(store, "link")
    store.translate(link, "bad")
    store.translate(TITLE, "X")
    await pause()
    await refuse(0, `blocks.0.translations.${DE}.link`)
    expect(requests[1].content.translations[DE].title?.value).toBe("X")
    expect(requests[1].content.blocks[0].translations).toEqual({
      [DE]: {},
    })
    await accept(1, { blocks: [{ ...requests[1].content.blocks[0], id: "a" }] })
    expect(store.getState().progress).toBe("incomplete")
    expect(Object.keys(store.getState().refused)).toEqual([link])
    expect(
      store.getState().content.blocks[0].translations[DE].link.value
    ).toBe("bad")

    store.translate(link, "")
    expect(store.getState()).toMatchObject({ progress: "saved", refused: {} })
  })

  it("saves a language's address and switch, and the rest without a refused one", async () => {
    const [slug, isEnabled] = ["slug", "is_enabled"].map((name) =>
      translationPath(name, DE)
    )
    const { store, requests, pause, accept, refuse } = open({ title: "A" })
    store.change({ [slug]: "", [isEnabled]: true })
    expect(store.getState().content.translations).toEqual({})
    store.change({ [isEnabled]: false })
    store.change({ [isEnabled]: true })
    await pause()
    expect(requests).toHaveLength(0)

    store.translate(TITLE, "X")
    store.change({ [slug]: "No!", [isEnabled]: false })
    await pause()
    const title = text("X", "A")
    expect(requests[0].content.translations).toEqual(
      german({ title, slug: "No!", is_enabled: false })
    )
    await refuse(0, slug)
    expect(requests[1].content.translations).toEqual(
      german({ title, is_enabled: false })
    )
    // Both are kept that are changed while the answer is on its way.
    store.change({ [isEnabled]: true, [slug]: "ueber" })
    await accept(1)
    await pause()
    expect(requests[2].content.translations).toEqual(
      german({ title, slug: "ueber" })
    )
    await accept(2)
    expect(store.getState()).toMatchObject({ progress: "saved", refused: {} })
  })

  it("does not refuse a translation for its original", async () => {
    const { store, requests, pause, accept, refuse } = open({ blocks: [hero()] })
    const { key } = store.getState().content.blocks[0]
    const original = blockFieldPath(key, "link")
    const link = inBlock(store, "link")
    store.change({ [original]: "bad" })
    store.translate(link, "/laden")
    await pause()
    expect(
      requests[0].content.blocks[0].translations[DE].link
    ).toEqual(text("/laden", "bad"))
    await refuse(
      0,
      "blocks.a.fields.link",
      `blocks.a.translations.${DE}.link.original`
    )
    expect(requests[1].content.blocks).toEqual([
      hero({ [DE]: { link: text("/laden", "/shop") } }),
    ])
    await accept(1)
    expect(Object.keys(store.getState().refused)).toEqual([original])

    // By now it is known that the original is not stored.
    store.translate(link, "/shop-de")
    await pause()
    expect(
      requests[2].content.blocks[0].translations[DE].link
    ).toEqual(text("/shop-de", "/shop"))
  })

  it("does not send again and again when a stored original is refused", async () => {
    const { store, requests, pause, refuse } = open({ title: "A" })
    store.translate(TITLE, "X")
    await pause()
    await refuse(0, `${TITLE}.original`)
    expect(requests).toHaveLength(1)
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "refused" },
    })
  })

  it("knows its own save after a lost answer, and someone else's", async () => {
    const { store, pause, fail, find } = open({ title: "A" })
    store.translate(TITLE, "X ")
    await pause()
    await fail(0, LOST)
    const save = store.save()
    await find(2, { title: "A", translations: german({ title: text("X", "A") }) })
    await save
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
    })

    store.translate(TITLE, "Y")
    await pause()
    await fail(1, LOST)
    const again = store.save()
    await find(
      3,
      { title: "A", translations: german({ title: text("Z", "A") }) },
      "Jane"
    )
    await again
    expect(store.getState()).toMatchObject({
      progress: "failed",
      failure: { reason: "conflict", savedBy: "Jane" },
      content: { translations: german({ title: text("Y", "A") }) },
    })
  })
})
