/** @jest-environment ./jest.browser.js */
import { act, render } from "@testing-library/react"
import { createElement, useEffect } from "react"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import { firstQuestion } from "../first-question"
import { useLeaveGuard } from "../use-leave-guard"

/** A draft whose save and publish are answered by the test. */
const makeStore = () => {
  const store = {
    unsaved: true,
    busy: false,
    succeeded: false,
    isUnsaved: () => store.unsaved || store.busy,
    isBusy: () => store.busy,
    didSucceed: () => store.succeeded,
    save: jest.fn(() => Promise.resolve()),
    giveUp: jest.fn(() => {
      store.unsaved = false
    }),
    answer: (_isSaved: boolean) => {},
    finish: jest.fn(
      () => new Promise<boolean>((resolve) => (store.answer = resolve))
    ),
  }
  return store
}

const open = (store: ReturnType<typeof makeStore>, ownPath?: string) => {
  let guard!: ReturnType<typeof useLeaveGuard>
  const Editor = () => {
    const current = useLeaveGuard(store, ownPath)
    useEffect(() => {
      guard = current
    })
    return null
  }
  const router = createMemoryRouter(
    [{ path: "/edit", element: createElement(Editor) }, { path: "*", element: "Elsewhere" }],
    { initialEntries: ["/edit"] }
  )
  const { unmount } = render(createElement(RouterProvider, { router }))
  return {
    guard: () => guard,
    path: () => router.state.location.pathname,
    go: (path = "/list") => act(() => router.navigate(path)),
    unmount,
  }
}
const settle = (change: () => void) =>
  act(async () => {
    change()
    await Promise.resolve()
  })

// React says so otherwise at each change.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
// React Router makes one for each navigation, and jsdom's does not fit Node's.
let close: (() => void) | undefined
afterEach(() => {
  close?.()
  firstQuestion.current = undefined
})
const start = (...args: Parameters<typeof open>) => {
  const editor = open(...args)
  close = editor.unmount
  return editor
}

describe("leaving an editor", () => {
  it("goes at once when all is saved", async () => {
    const store = makeStore()
    store.unsaved = false
    const editor = start(store)
    await editor.go()
    expect(editor.path()).toBe("/list")
    expect(store.finish).not.toHaveBeenCalled()
  })

  it("is not what an entry's new address is", async () => {
    const store = makeStore()
    const editor = start(store, "/pages/1")
    await editor.go("/pages/1")
    expect(editor.path()).toBe("/pages/1")
  })

  it("waits for the save, and goes", async () => {
    const store = makeStore()
    const editor = start(store)
    await editor.go()
    expect(editor.path()).toBe("/edit")
    expect(editor.guard().isLeaving).toBe(true)
    await settle(() => store.answer(true))
    expect(editor.path()).toBe("/list")
  })

  it("asks when the save fails, and then stays or goes", async () => {
    const store = makeStore()
    const editor = start(store)
    await editor.go()
    await settle(() => store.answer(false))
    expect(editor.guard().isAsking).toBe(true)
    await settle(() => editor.guard().stay())
    expect(editor.guard()).toMatchObject({ isAsking: false, isLeaving: false })
    expect(editor.path()).toBe("/edit")

    await editor.go()
    await settle(() => store.answer(false))
    await settle(() => editor.guard().leave())
    expect(store.giveUp).toHaveBeenCalled()
    expect(editor.path()).toBe("/list")
  })

  it("stays without a question when a publish was refused", async () => {
    const store = makeStore()
    Object.assign(store, { unsaved: false, busy: true })
    const editor = start(store)
    await editor.go()
    store.busy = false
    await settle(() => store.answer(true))
    expect(editor.path()).toBe("/edit")
    expect(editor.guard()).toMatchObject({ isAsking: false, isLeaving: false })
  })

  it("goes when the publish was done", async () => {
    const store = makeStore()
    Object.assign(store, { unsaved: false, busy: true })
    const editor = start(store)
    await editor.go()
    Object.assign(store, { busy: false, succeeded: true })
    await settle(() => store.answer(true))
    expect(editor.path()).toBe("/list")
  })

  it("asks first about what lies over the editor, and saves after that", async () => {
    const store = makeStore()
    const ask = jest.fn()
    firstQuestion.current = { isHeld: () => true, ask }
    const editor = start(store)
    await editor.go()
    expect(ask).toHaveBeenCalledTimes(1)
    expect(store.finish).not.toHaveBeenCalled()

    firstQuestion.current = undefined
    await settle(() => ask.mock.calls[0][0].goOn())
    expect(store.finish).toHaveBeenCalledTimes(1)
    await settle(() => store.answer(true))
    expect(editor.path()).toBe("/list")
  })

  it("is called off by what lies over the editor", async () => {
    const store = makeStore()
    const ask = jest.fn()
    firstQuestion.current = { isHeld: () => true, ask }
    const editor = start(store)
    await editor.go()
    await settle(() => ask.mock.calls[0][0].stay())
    expect(editor.path()).toBe("/edit")
    expect(store.finish).not.toHaveBeenCalled()
  })

  it("does not wait for what was deleted", async () => {
    const store = makeStore()
    const editor = start(store)
    act(() => editor.guard().drop())
    store.unsaved = true
    await editor.go()
    expect(editor.path()).toBe("/list")
  })
})
