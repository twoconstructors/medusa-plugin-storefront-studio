/// <reference types="jest" />
import {
  FIRST_RETRY_DELAY,
  SAVE_DELAY,
  UNDO_PAUSE,
} from "../../../../definitions/pauses"
import type {
  BlockDescription,
  ContentError,
  DefinitionDescription,
  DraftContent,
  FieldDescription,
  FieldKind,
} from "../../../../definitions"
import { mapItems } from "../../../../definitions/items"
import {
  copyOf,
  itemsOf,
  moved,
  newBlock,
  newItem,
  withItems,
  type EditedBlock,
} from "../blocks"
import { changesOf, withoutAddedParts } from "../changes"
import {
  blockFieldPath,
  blockLocalesPath,
  blockPath,
  itemFieldPath,
  itemPath,
  translationPath,
  wholeAt,
  type EditedContent,
} from "../draft-parts"
import {
  DraftStore,
  type SaveFailure,
  type StoredDraft,
} from "../draft-store"
import type { MedusaEdit } from "../medusa-edits"
import { losesOutdated, outdatedPaths } from "../outdated"
import { UndoList, undoKeyOf } from "../undo"

type Status = "draft" | "published" | "changed"
type Entry = {
  id: string
  status: Status
  draft: StoredDraft
  medusa_edits: MedusaEdit[] | null
}
type Answer =
  | { entry: Entry }
  | { errors: ContentError[] }
  | { failure: SaveFailure }

const field = (
  name: string,
  kind: FieldKind = "text",
  more: Partial<FieldDescription> = {}
): FieldDescription => ({
  name,
  kind,
  label: name,
  required: false,
  translatable: ["text", "textarea", "rich_text", "link", "image"].includes(kind),
  ...more,
})
const define = (
  type: string,
  fields: FieldDescription[],
  is_enabled = true
): BlockDescription => ({
  type,
  label: type,
  description: null,
  fields,
  together: [],
  is_enabled,
})

const PAGE: DefinitionDescription = define("page", [field("seo_title")])
const HERO = define("hero", [
  field("heading"),
  field("wide", "boolean"),
  field("products", "products"),
])
const FAQ = define("faq", [
  field("heading"),
  field("questions", "list", { fields: [field("question"), field("answer")] }),
])
const OFF = define("off", [field("text")], false)
const TYPES = [HERO, FAQ, OFF]
const QUESTION: DefinitionDescription = {
  ...define("question", [field("question"), field("answer")]),
}

const EMPTY: DraftContent = {
  title: "",
  slug: "",
  sales_channel_ids: null,
  fields: { seo_title: "" },
  translations: {},
  blocks: [],
}
const hero = (id: string, heading: string, more: object = {}) => ({
  id,
  type: "hero",
  locales: null,
  fields: { heading, wide: false, products: [], ...more },
  translations: {},
})
const faq = (id: string, ...questions: string[]) => ({
  id,
  type: "faq",
  locales: null,
  fields: {
    heading: "",
    questions: questions.map((question) => ({
      id: `${id}_${question}`,
      fields: { question, answer: "" },
      translations: {},
    })),
  },
  translations: {},
})

/** A store whose requests wait until the test answers them. */
function open(draft?: Partial<DraftContent>) {
  const requests: {
    content: DraftContent
    entry: Entry | undefined
    answer: (answer: Answer) => void
  }[] = []
  const reads: ((answer: { entry: Entry }) => void)[] = []
  const publishes: { entry: Entry; answer: (answer: Answer) => void }[] = []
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
    restore: () => new Promise(() => {}),
    read: () => new Promise((answer) => reads.push(answer)),
    readVersion: () => new Promise(() => {}),
    isForGood: (before, after, stored) =>
      losesOutdated(outdatedPaths(stored, PAGE, TYPES), before, after, stored),
  })
  const settle = () => jest.advanceTimersByTimeAsync(0)
  let ids = 0
  /** With an id for each block and item that has none, as the server gives them. */
  const withNewIds = (content: DraftContent): DraftContent => ({
    ...content,
    blocks: content.blocks.map((block) => {
      const withId = <Thing extends { id?: string }>(thing: Thing) => ({
        ...thing,
        id: thing.id ?? `new_${++ids}`,
      })
      return mapItems(withId(block), withId)
    }),
  })
  const entryWith = (
    content: DraftContent,
    revision: number,
    status: Status = "draft"
  ): Entry => ({
    id: "e1",
    status,
    draft: { ...content, revision, saved_by: null },
    medusa_edits: [],
  })
  const accept = async (index: number) => {
    const { content, entry, answer } = requests[index]
    answer({
      entry: entryWith(withNewIds(content), (entry?.draft.revision ?? 0) + 1),
    })
    await settle()
  }
  return {
    store,
    requests,
    accept,
    pause: () => jest.advanceTimersByTimeAsync(SAVE_DELAY),
    /** Sends what waits and stores it. */
    save: async () => {
      await jest.advanceTimersByTimeAsync(SAVE_DELAY)
      await accept(requests.length - 1)
      expect(store.getState().progress).toBe("saved")
    },
    refuse: async (index: number, path: string, code: ContentError["code"]) => {
      requests[index].answer({ errors: [{ path, code, message: "No" }] })
      await settle()
    },
    fail: async (index: number, mayBeStored: boolean) => {
      requests[index].answer({ failure: { reason: "no_answer", mayBeStored } })
      await settle()
    },
    /** Answers the last read. */
    find: async (content: DraftContent, revision: number, status?: Status) => {
      reads.at(-1)!({ entry: entryWith(withNewIds(content), revision, status) })
      await settle()
    },
    publish: async (answer?: Answer) => {
      const done = store.publish()
      await settle()
      const { entry, answer: send } = publishes.at(-1)!
      send(
        answer ?? {
          entry: {
            ...entry,
            status: "published",
            draft: {
              ...entry.draft,
              // The server has used it up.
              translations: Object.fromEntries(
                Object.entries(entry.draft.translations).map(
                  ([locale, { title, ...rest }]) => [
                    locale,
                    {
                      ...rest,
                      ...(title &&
                        title.value !== "" && {
                          title: { value: title.value, original: title.original },
                        }),
                    },
                  ]
                )
              ),
            },
          },
        }
      )
      await settle()
      return done
    },
    blocks: () => store.getState().content.blocks,
    can: () => {
      const { canUndo, canRedo } = store.getState()
      return [canUndo, canRedo]
    },
  }
}

const headings = (blocks: EditedBlock[]) =>
  blocks.map(({ fields }) => fields.heading)
const questions = (block: EditedBlock) =>
  itemsOf(block, "questions").map(({ fields }) => fields.question)
const without = (key: string) => (blocks: EditedBlock[]) =>
  blocks.filter((block) => block.key !== key)

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("UndoList", () => {
  const content = (parts: Partial<EditedContent>): EditedContent => ({
    ...(EMPTY as EditedContent),
    ...parts,
  })
  const A = content({ title: "A" })
  const B = content({ title: "B" })
  const C = content({ title: "C" })

  it("goes back and forward one change at a time", () => {
    const list = new UndoList()
    expect(list.undo(A)).toBeUndefined()
    list.add("title", A, B)
    list.add("title", B, C)
    expect(list.canRedo).toBe(false)
    expect(list.undo(C)).toEqual({ path: "title", content: B })
    expect(list.undo(B)).toEqual({ path: "title", content: A })
    expect([list.canUndo, list.canRedo]).toEqual([false, true])
    expect(list.redo(A)?.content).toEqual(B)
    expect(list.redo(B)?.content).toEqual(C)
    expect(list.redo(C)).toBeUndefined()
  })

  it("has nothing to redo after another change, but not after none", () => {
    const list = new UndoList()
    list.add("title", A, B)
    list.undo(B)
    list.add("title", A, A)
    expect(list.canRedo).toBe(true)
    list.add("title", A, C)
    expect(list.canRedo).toBe(false)
  })

  it("leaves alone what the change was not about", () => {
    const list = new UndoList()
    list.add("title", A, B)
    const now = content({ title: "B", slug: "by-the-server" })
    expect(list.undo(now)?.content).toEqual(
      content({ title: "A", slug: "by-the-server" })
    )
  })

  it("takes what is typed without a long pause for one change", () => {
    const list = new UndoList()
    list.add("title", A, B, true)
    jest.advanceTimersByTime(UNDO_PAUSE - 1)
    list.add("title", B, C, true)
    jest.advanceTimersByTime(UNDO_PAUSE - 1)
    const D = content({ title: "D" })
    list.add("title", C, D, true)
    jest.advanceTimersByTime(UNDO_PAUSE)
    const E = content({ title: "E" })
    list.add("title", D, E, true)
    expect(list.undo(E)?.content).toEqual(D)
    expect(list.undo(D)?.content).toEqual(A)
  })

  it("starts another change in another field, and after one that is not typed", () => {
    const list = new UndoList()
    const slug = content({ title: "B", slug: "b" })
    const more = content({ title: "Bb", slug: "b" })
    const chosen = content({ title: "Bb", slug: "b", sales_channel_ids: [] })
    const last = content({ title: "Bbb", slug: "b", sales_channel_ids: [] })
    list.add("title", A, B, true)
    list.add("slug", B, slug, true)
    list.add("title", slug, more, true)
    list.add("sales_channel_ids", more, chosen)
    list.add("title", chosen, last, true)
    let now = last
    for (const expected of [chosen, more, slug, B, A]) {
      now = list.undo(now)!.content
      expect(now).toEqual(expected)
    }
    expect(list.canUndo).toBe(false)
  })

  it("starts another change when one was undone in between", () => {
    const list = new UndoList()
    list.add("title", A, B, true)
    list.undo(B)
    list.add("title", A, C, true)
    expect(list.undo(C)?.content).toEqual(A)
    expect(list.canUndo).toBe(false)
  })

  it("has nothing to undo of what was typed and taken back", () => {
    const list = new UndoList()
    list.add("title", A, B, true)
    list.add("title", B, A, true)
    expect(list.canUndo).toBe(false)
  })

  it("starts again, with what is typed on in the same field", () => {
    const list = new UndoList()
    list.add("title", A, B)
    list.startAgain("title")
    list.add("title", B, C, true)
    expect(list.canUndo).toBe(false)
    list.add("slug", C, content({ title: "C", slug: "c" }), true)
    expect(list.canUndo).toBe(true)
  })
})

describe("the keys", () => {
  const press = (key: string, more: object = {}) =>
    undoKeyOf({
      key,
      code: "",
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      isComposing: false,
      ...more,
    })
  const ctrlKey = true
  const metaKey = true
  const shiftKey = true

  it("undo and redo", () => {
    expect(press("z", { ctrlKey })).toBe("undo")
    expect(press("Z", { metaKey })).toBe("undo")
    expect(press("Z", { ctrlKey, shiftKey })).toBe("redo")
    expect(press("z", { metaKey, shiftKey })).toBe("redo")
    expect(press("y", { ctrlKey })).toBe("redo")
  })

  it("are found by their place on a keyboard with other letters", () => {
    expect(press("ζ", { ctrlKey, code: "KeyZ" })).toBe("undo")
    expect(press("я", { ctrlKey, code: "KeyZ" })).toBe("undo")
    // Of a German keyboard, where the letter counts and not the place.
    expect(press("z", { ctrlKey, code: "KeyY" })).toBe("undo")
    expect(press("y", { ctrlKey, code: "KeyZ" })).toBe("redo")
  })

  it("do nothing alone, or with others", () => {
    expect(press("z")).toBeUndefined()
    expect(press("y", { metaKey })).toBeUndefined()
    expect(press("z", { ctrlKey, altKey: true })).toBeUndefined()
    expect(press("z", { ctrlKey, metaKey })).toBeUndefined()
    expect(press("z", { ctrlKey, isComposing: true })).toBeUndefined()
    expect(press("b", { ctrlKey })).toBeUndefined()
  })
})

describe("DraftStore that undoes", () => {
  it("has one list for all of the page, also of what is saved", async () => {
    const { store, blocks, can, save } = open({
      title: "Us",
      blocks: [hero("h1", "One")],
    })
    const heading = blockFieldPath(blocks()[0].key, "heading")
    const german = translationPath("title", "de-DE")
    store.change({ title: "We", slug: "we" })
    store.change({ [heading]: "Two" })
    await save()
    store.change({ "fields.seo_title": "Search" })
    store.translate(german, "Wir")
    store.change({ [translationPath("is_enabled", "de-DE")]: false })
    const all = store.getState().content

    const paths: (string | undefined)[] = []
    while (store.getState().canUndo) {
      paths.push(store.undo()?.path)
    }
    expect(paths).toEqual([
      translationPath("is_enabled", "de-DE"),
      german,
      "fields.seo_title",
      heading,
      "title",
    ])
    expect(store.getState().content).toMatchObject({
      title: "Us",
      slug: "",
      fields: { seo_title: "" },
    })
    expect(headings(blocks())).toEqual(["One"])
    expect(can()).toEqual([false, true])
    expect(store.undo()).toBeUndefined()

    while (store.getState().canRedo) {
      store.redo()
    }
    expect(store.getState().content).toEqual(all)
    await save()
  })

  it("tells where it was and what is different now", () => {
    const { store } = open({ title: "A" })
    store.change({ title: "B" }, true)
    expect(store.undo()).toMatchObject({
      path: "title",
      before: { title: "B" },
      after: { title: "A" },
    })
  })

  it("is saved again at once when the stored draft is back", async () => {
    const { store, requests, pause, save } = open({ title: "A" })
    store.change({ title: "B" })
    expect(store.getState().progress).toBe("saving")
    store.undo()
    expect(store.getState().progress).toBe("saved")
    expect(store.isUnsaved()).toBe(false)
    await pause()
    expect(requests).toHaveLength(0)

    store.redo()
    await save()
    expect(requests[0].content.title).toBe("B")
  })

  it("brings back order, copies, items and choices", async () => {
    const { store, blocks, save } = open({
      blocks: [hero("h1", "One"), faq("f1", "A", "B")],
    })
    const [first, second] = blocks()
    const list = blockFieldPath(second.key, "questions")
    const [a, b] = itemsOf(second, "questions")
    const changeItems = (change: (items: typeof a[]) => typeof a[]) =>
      store.changeBlocks(
        (all) =>
          all.map((block) =>
            block.key === second.key
              ? withItems(block, "questions", change(itemsOf(block, "questions")))
              : block
          ),
        itemPath(list, a.key)
      )

    store.changeBlocks((all) => moved(all, first.key, 1), blockPath(first.key))
    changeItems((items) => moved(items, a.key, 1))
    changeItems((items) => [...items, newItem(QUESTION)])
    changeItems((items) => items.filter(({ key }) => key !== b.key))
    const copy = copyOf(first, HERO, first)
    store.changeBlocks((all) => [...all, copy], blockPath(copy.key))
    const products = blockFieldPath(first.key, "products")
    store.change({ [products]: ["p1", "p2"] })
    store.change({ [blockLocalesPath(first.key)]: ["de-DE"] })
    await save()

    const undo = () => store.undo()?.path
    expect(undo()).toBe(blockLocalesPath(first.key))
    expect(blocks()[1].locales).toBeNull()
    expect(undo()).toBe(products)
    expect(blocks()[1].fields.products).toEqual([])
    expect(undo()).toBe(blockPath(copy.key))
    expect(headings(blocks())).toEqual(["", "One"])
    expect(questions(blocks()[0])).toEqual(["A", ""])
    undo()
    expect(questions(blocks()[0])).toEqual(["B", "A", ""])
    undo()
    expect(questions(blocks()[0])).toEqual(["B", "A"])
    expect(undo()).toBe(itemPath(list, a.key))
    expect(questions(blocks()[0])).toEqual(["A", "B"])
    expect(undo()).toBe(blockPath(first.key))
    expect(headings(blocks())).toEqual(["One", ""])
    await save()
    expect(blocks().map(({ id }) => id)).toEqual(["h1", "f1"])
    expect(itemsOf(blocks()[1], "questions").map(({ id }) => id)).toEqual([
      "f1_A",
      "f1_B",
    ])
  })

  it("gives a removed block its id and its place again after a save", async () => {
    const { store, blocks, requests, save } = open({
      blocks: [hero("h1", "One"), faq("f1", "A"), hero("h2", "Two")],
    })
    const { key } = blocks()[1]
    store.changeBlocks(without(key), blockPath(key))
    await save()
    expect(blocks()).toHaveLength(2)
    expect(store.undo()?.path).toBe(blockPath(key))
    expect(blocks()[1].key).toBe(key)
    await save()
    expect(requests[1].content.blocks[1]).toEqual(faq("f1", "A"))
  })
})

describe("DraftStore that undoes at a bad moment", () => {
  it("keeps a later change when it undoes during a save", async () => {
    const { store, requests, pause, accept, save } = open({ title: "A" })
    store.change({ title: "B" })
    await pause()
    store.undo()
    store.change({ slug: "later" })
    await accept(0)
    expect(store.getState().content).toMatchObject({ title: "A", slug: "later" })
    await save()
    expect(requests[1].content).toMatchObject({ title: "A", slug: "later" })
    // Neither the answer nor the save is a change of its own.
    expect(store.undo()?.after).toMatchObject({ title: "A", slug: "" })
    expect(store.getState().canUndo).toBe(false)
  })

  it("keeps the id that a block and its item got meanwhile", async () => {
    const { store, blocks, requests, pause, accept, save } = open({})
    const block = newBlock(FAQ)
    store.changeBlocks((all) => [...all, block], blockPath(block.key))
    const list = blockFieldPath(block.key, "questions")
    const item = newItem(QUESTION)
    store.changeBlocks(
      (all) => all.map((one) => withItems(one, "questions", [item])),
      itemPath(list, item.key)
    )
    const question = itemFieldPath(list, item.key, "question")
    store.change({ [question]: "Why?" })
    await pause()
    // All of it is gone before the server has answered with the ids.
    store.undo()
    store.undo()
    store.undo()
    expect(blocks()).toEqual([])
    await accept(0)
    expect(blocks()).toEqual([])
    store.redo()
    store.redo()
    store.redo()
    expect(questions(blocks()[0])).toEqual(["Why?"])
    const { id } = blocks()[0]
    expect(id).toMatch(/^new_/)
    expect(itemsOf(blocks()[0], "questions")[0].id).toMatch(/^new_/)
    // Meanwhile the draft without it is on its way, and then the block is new again.
    expect(requests[1].content.blocks).toEqual([])
    await accept(1)
    expect(requests[2].content.blocks[0].id).toBe(id)
    await accept(2)
    expect(store.getState().progress).toBe("saved")

    store.changeBlocks(without(block.key), blockPath(block.key))
    await save()
    store.undo()
    await save()
    expect(requests.at(-1)!.content.blocks[0].id).toBe(id)
  })

  it("takes back a refused value, and refuses it again when it is redone", async () => {
    const { store, requests, pause, refuse, accept } = open({ slug: "old" })
    store.change({ slug: "No!" })
    store.change({ title: "Later" })
    await pause()
    await refuse(0, "slug", "invalid_slug")
    await accept(1)
    expect(store.getState().progress).toBe("incomplete")

    store.undo()
    store.undo()
    expect(store.getState()).toMatchObject({
      content: { title: "", slug: "old" },
      refused: {},
    })
    store.redo()
    expect(store.getState().refused).toHaveProperty("slug")
    store.redo()
    expect(store.getState()).toMatchObject({
      content: { title: "Later", slug: "No!" },
      progress: "incomplete",
    })
    await pause()
    expect(requests).toHaveLength(2)
  })

  it("undoes without a connection, and saves the rest when it is back", async () => {
    const { store, requests, pause, fail, accept } = open({ title: "A" })
    store.open()
    store.change({ title: "B" })
    await pause()
    await fail(0, false)
    expect(store.getState().progress).toBe("failed")
    store.change({ slug: "later" })
    store.undo()
    store.undo()
    expect(store.getState().progress).toBe("saved")
    store.redo()
    store.change({ slug: "other" })
    await pause()
    await fail(1, false)
    await jest.advanceTimersByTimeAsync(FIRST_RETRY_DELAY * 2)
    await accept(2)
    expect(requests[2].content).toMatchObject({ title: "B", slug: "other" })
    expect(store.getState().progress).toBe("saved")
  })

  it("undoes what was stored although its answer was lost", async () => {
    const { store, requests, pause, fail, find, accept } = open({ title: "A" })
    store.open()
    store.change({ title: "B" })
    await pause()
    await fail(0, true)
    store.undo()
    // The server can have it, so nothing says that all is saved.
    expect(store.isUnsaved()).toBe(true)
    await pause()
    await find({ ...EMPTY, title: "B" }, 2)
    expect(store.getState().content.title).toBe("A")
    expect(requests[1].content.title).toBe("A")
    await accept(1)
    expect(store.getState()).toMatchObject({
      progress: "saved",
      failure: undefined,
    })
    store.redo()
    expect(store.getState().content.title).toBe("B")
  })

  it("goes on across a publish, without what that has used up", async () => {
    const german = translationPath("title", "de-DE")
    const { store, save, publish, can } = open({ title: "A" })
    store.change({ title: "B" })
    // Only that it is kept over the text in Medusa, and then another text over it.
    store.keepOver(german, "In Medusa")
    store.translate(german, "Neu")
    await save()
    await publish()
    expect(store.getState().progress).toBe("live")

    expect(store.undo()?.path).toBe(german)
    expect(store.getState().content.translations["de-DE"]?.title).toBeUndefined()
    expect(store.getState().progress).toBe("saving")
    // The one that only kept it is no change any more.
    expect(store.undo()?.path).toBe("title")
    expect(can()).toEqual([false, true])
    store.redo()
    store.redo()
    expect(store.getState().content.translations["de-DE"].title).toEqual({
      value: "Neu",
      original: "B",
    })
  })

  it("keeps what it could redo when a publish was refused", async () => {
    const german = translationPath("title", "de-DE")
    const { store, save, publish } = open({ title: "A" })
    store.keepOver(german, "In Medusa")
    await save()
    await publish({
      errors: [{ path: "title", code: "required", message: "No" }],
    })
    store.undo()
    store.redo()
    expect(store.getState().content.translations["de-DE"].title).toEqual({
      value: "",
      original: "A",
      replaces: "In Medusa",
    })
  })

  it("starts again with someone else's draft", async () => {
    const { store, can } = open({ title: "A" })
    store.change({ title: "B" })
    store.change({ title: "C" })
    store.undo()
    expect(can()).toEqual([true, true])
    store.replace({
      id: "e1",
      status: "draft",
      draft: { ...EMPTY, title: "Theirs", revision: 7, saved_by: null },
      medusa_edits: [],
    })
    expect(can()).toEqual([false, false])
    expect(store.undo()).toBeUndefined()
    expect(store.getState().content.title).toBe("Theirs")
  })

  it("brings a block back with a new id when the old one is refused", async () => {
    const { store, blocks, requests, save, pause, refuse, accept } = open({
      blocks: [hero("old_1", "One"), hero("h2", "Two")],
    })
    const { key } = blocks()[0]
    store.changeBlocks(without(key), blockPath(key))
    await save()
    store.undo()
    await pause()
    await refuse(1, "blocks.0.id", "invalid_id")
    expect(requests[2].content.blocks[0].id).toBeUndefined()
    expect(requests[2].content.blocks[1].id).toBe("h2")
    await accept(2)
    expect(store.getState().progress).toBe("saved")
    expect(blocks()[0]).toMatchObject({ key, id: expect.stringMatching(/^new_/) })
  })

  it("gives a new id only to what the errors name, and comes to an end", async () => {
    const { store, blocks, requests, save, pause, refuse, accept } = open({
      blocks: [hero("old_1", "One"), faq("f1", "A", "B"), hero("h3", "Three")],
    })
    store.changeBlocks(() => [], blockPath(blocks()[0].key))
    await save()
    store.undo()
    await pause()
    const idsIn = (index: number) =>
      requests[index].content.blocks.map(({ id }) => id)
    const itemIdsIn = (index: number) =>
      (requests[index].content.blocks[1].fields.questions as { id?: string }[]).map(
        ({ id }) => id
      )
    // By its place, as the server names one with a wrong prefix.
    await refuse(1, "blocks.0.id", "invalid_id")
    expect(idsIn(2)).toEqual([undefined, "f1", "h3"])
    expect(itemIdsIn(2)).toEqual(["f1_A", "f1_B"])
    // By its id, as it names one that another entry has.
    await refuse(2, "blocks.f1.fields.questions.f1_B.id", "duplicate_id")
    expect(idsIn(3)).toEqual([undefined, "f1", "h3"])
    expect(itemIdsIn(3)).toEqual(["f1_A", undefined])
    await refuse(3, "blocks.h3.id", "duplicate_id")
    expect(idsIn(4)).toEqual([undefined, "f1", undefined])
    // There is nothing to leave out for the same error once more.
    await refuse(4, "blocks.2.id", "duplicate_id")
    expect(requests).toHaveLength(5)
    expect(store.getState().failure).toMatchObject({ reason: "refused" })
    void store.save()
    await accept(5)
    expect(store.getState().progress).toBe("saved")
    expect(blocks().map(({ id }) => id)).toEqual([
      expect.stringMatching(/^new_/),
      "f1",
      expect.stringMatching(/^new_/),
    ])
  })

  it("takes back a field of the page that the draft did not have yet", async () => {
    const { store, requests, pause, accept } = open({ title: "A", fields: {} })
    store.change({ "fields.seo_title": "New" })
    await pause()
    await accept(0)
    expect(store.getState().progress).toBe("saved")

    store.undo()
    expect(store.getState()).toMatchObject({
      progress: "saving",
      content: { fields: {} },
    })
    await pause()
    // Left out, so that the server fills in what is empty for the field.
    expect(requests[1].content.fields).toEqual({})
    requests[1].answer({
      entry: {
        id: "e1",
        status: "draft",
        draft: { ...EMPTY, title: "A", revision: 3, saved_by: null },
        medusa_edits: [],
      },
    })
    await pause()
    expect(store.getState()).toMatchObject({
      progress: "saved",
      content: { fields: { seo_title: "" } },
    })
    expect(requests).toHaveLength(2)
    store.redo()
    expect(store.getState().content.fields).toEqual({ seo_title: "New" })
  })
})

describe("what the server would refuse as new", () => {
  const OLD: Partial<DraftContent> = {
    title: "Us",
    blocks: [
      hero("h1", "One"),
      { ...hero("o1", ""), type: "off", fields: { text: "" } },
      { ...hero("g1", ""), type: "gone", fields: { text: "Old" } },
      {
        ...hero("h2", "Two", { wide: "yes", subtitle: "Gone" }),
        translations: {
          "de-DE": {
            heading: { value: "Zwei", original: "Two" },
            subtitle: { value: "Weg", original: "Gone" },
          },
        },
      },
    ],
  }

  it("is found in the stored draft", () => {
    const { store, blocks } = open(OLD)
    const [, off, gone, last] = blocks()
    expect(outdatedPaths(store.getState().stored, PAGE, TYPES).sort()).toEqual(
      [
        blockPath(off.key),
        blockPath(gone.key),
        blockFieldPath(last.key, "wide"),
        blockFieldPath(last.key, "subtitle"),
        translationPath(blockFieldPath(last.key, "subtitle"), "de-DE"),
      ].sort()
    )
  })

  it("is not brought back, so that the list starts again", () => {
    for (const index of [1, 2, 3]) {
      const { store, blocks, can } = open(OLD)
      const { key } = blocks()[index]
      store.change({ title: "We" })
      expect(store.willBeForGood(without(key))).toBe(true)
      store.changeBlocks(without(key), blockPath(key))
      expect(can()).toEqual([false, false])
      expect(store.undo()).toBeUndefined()
      expect(blocks()).toHaveLength(3)
    }
  })

  it("does not come back into a field either, once it is replaced", async () => {
    const { store, blocks, can, save } = open(OLD)
    const { key } = blocks()[3]
    store.change({ [blockFieldPath(key, "wide")]: true })
    expect(can()).toEqual([false, false])
    store.change({ [blockFieldPath(key, "wide")]: false })
    expect(can()).toEqual([true, false])
    await save()
    store.undo()
    expect(blocks()[3].fields.wide).toBe(true)

    store.change({ title: "We" })
    store.change({ [blockFieldPath(key, "subtitle")]: null })
    expect(can()).toEqual([false, false])
  })

  it("stays through every other change of its block and of its page", () => {
    const { store, blocks, can } = open(OLD)
    const [first, off, , last] = blocks()
    expect(store.willBeForGood(without(first.key))).toBe(false)
    store.changeBlocks(without(first.key), blockPath(first.key))
    store.changeBlocks((all) => moved(all, off.key, 1), blockPath(off.key))
    store.change({ [blockFieldPath(off.key, "text")]: "New" })
    store.change({ [blockFieldPath(last.key, "heading")]: "Three" })
    let count = 0
    while (store.undo()) {
      count++
    }
    expect(count).toBe(4)
    expect(can()).toEqual([false, true])
    expect(blocks()).toEqual(store.getState().stored.blocks)
  })
})

describe("the places of whole blocks and items", () => {
  it("are told from those of what is in them", () => {
    const list = blockFieldPath("b1", "questions")
    expect(wholeAt(blockPath("b1"))).toEqual({ block: "b1" })
    expect(wholeAt(itemPath(list, "b2"))).toEqual({
      block: "b1",
      item: { list: "questions", key: "b2" },
    })
    for (const path of [
      "title",
      "fields.seo_title",
      list,
      blockLocalesPath("b1"),
      itemFieldPath(list, "b2", "question"),
      translationPath("title", "de-DE"),
      translationPath(blockFieldPath("b1", "heading"), "de-DE"),
    ]) {
      expect(wholeAt(path)).toBeUndefined()
    }
  })

  it("say all that an added one has", () => {
    const { store, blocks } = open({ blocks: [faq("f1", "A"), hero("h1", "One")] })
    const [questions] = blocks()
    store.changeBlocks(without(questions.key), blockPath(questions.key))
    store.change({ title: "New" })
    const { content, stored } = store.getState()
    const changes = changesOf({ content: stored, stored: content }, PAGE, TYPES)
    expect(withoutAddedParts(changes).map(({ kind }) => kind)).toEqual([
      "title",
      "added",
    ])
  })
})
