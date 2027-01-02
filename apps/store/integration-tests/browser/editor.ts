/** What the tests of the editor share. */
import { toast } from "@medusajs/ui"
import type {
  APIRequestContext,
  Locator,
  Page,
  Request,
} from "@playwright/test"
import {
  FIRST_RETRY_DELAY,
  SAVE_DELAY,
  UNDO_PAUSE,
} from "medusa-plugin-storefront-studio/definitions/pauses"
import { expect, signIn } from "./test"

export const PATH = "/storefront/pages"
export const ENTRIES = "/admin/content/entries"
export const OWN_ADDRESS = /\/app\/storefront\/pages\/sfentry_\w+$/

export const editor = (page: Page) => page.getByRole("dialog")
/** By its label, which also says whether it can stay empty. */
export const field = (page: Page, name: string) =>
  editor(page).getByRole("textbox", {
    name: new RegExp(`^${name}( \\(optional\\))?$`),
  })
/** What an empty title and an empty address show, or `null` for nothing. */
export async function expectExamples(
  page: Page,
  title: string | null,
  address: string | null
) {
  for (const [name, example] of [
    ["Title", title],
    ["Address", address],
  ] as const) {
    await expect
      .poll(() => field(page, name).getAttribute("placeholder"))
      .toBe(example)
  }
}
/** The one of a rich text. A Hero has a text too, which is optional. */
export const richTextBox = (page: Page) =>
  editor(page).getByRole("textbox", { name: "Text", exact: true })
export const progress = (page: Page) => editor(page).getByRole("status")
export const tab = (page: Page, name: string) =>
  editor(page).getByRole("tab", { name })
export const close = (page: Page) =>
  editor(page).getByRole("button", { name: "Close editor" }).click()
export const prompt = (page: Page) => page.getByRole("alertdialog")
export const alert = (page: Page) => editor(page).getByRole("alert")
export const button = (page: Page, name: string) =>
  editor(page).getByRole("button", { name, exact: true })
/** What opens before a publish. The editor behind it is hidden from everyone. */
export const summary = (page: Page) =>
  page.getByRole("dialog", { name: /^Publish / })
/** Publishes what is open, by way of its summary. */
export async function publishPage(page: Page) {
  await button(page, "Publish").click()
  await publishSummary(page)
}
/** Publishes from the summary that is open, or about to open. */
export const publishSummary = (page: Page) =>
  summary(page).getByRole("button", { name: "Publish", exact: true }).click()
/** What opens and closes a block, by its label and its first text. */
export const toggle = (page: Page, name: string) =>
  editor(page).getByRole("button", { name: new RegExp(`^(Open|Close) ${name}$`) })
/** The questions of the FAQ that is open. */
export const questionList = (page: Page) =>
  editor(page).getByRole("group", { name: "Questions", exact: true })
/** What opens and closes each question, from top to bottom. */
export const questionTitles = (page: Page) =>
  questionList(page).getByRole("heading", { level: 4 }).getByRole("button")
export const questionTitle = (page: Page, name: string) =>
  questionTitles(page).and(page.getByRole("button", { name, exact: true }))
/** The name of something to choose, which can have more about it after that. */
export const startingWith = (name: string) =>
  new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`)
/** What opens after a conflict. */
export const changesDialog = (
  page: Page,
  name: string | RegExp = /saved .*while you were editing$/
) => page.getByRole("alertdialog", { name })
/** The X of Medusa's drawer. Before 2.23.2, it has no name. */
export const closeX = (drawer: Locator) => drawer.locator("kbd + button")
/** Before Medusa 2.24.2, the one below is Medusa's own, which has no disabled button. */
export const hasOwnLooks = "custom" in toast

/** The message that a page is live. It is outside the editor. */
export const liveMessage = (page: Page, title: string) =>
  page.locator("[data-sonner-toast]", { hasText: `${title} is live` })

/** Waits until a publish is done. */
export async function expectLive(page: Page, title: string) {
  await expect(liveMessage(page, title).first()).toBeVisible()
  await expect(editor(page).getByText("Published", { exact: true })).toBeVisible()
  await expect(progress(page)).toHaveText("Saved")
}

/** How high the area is that a finger can hit, which is more than is drawn. */
export const tapHeight = async (target: Locator) => {
  // Also waits until it stands still: a menu is smaller while it opens.
  await target.scrollIntoViewIfNeeded()
  return await target.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    const isHit = (at: number) =>
      element.contains(document.elementFromPoint(x + width / 2, at))
    let top = y + height / 2
    let bottom = top
    while (isHit(top - 1)) {
      top--
    }
    while (isHit(bottom + 1)) {
      bottom++
    }
    return bottom - top + 1
  })
}

/** What is stored for a rich text of one paragraph. */
export const richText = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  })

export async function answerOf(
  request: ReturnType<APIRequestContext["post"]>
): Promise<any> {
  const answer = await request
  expect(answer.ok(), await answer.text()).toBe(true)
  return await answer.json()
}

/** Adds another user, and gives back the headers for a request of theirs. */
export const addUser = async (
  ...args: Parameters<typeof createUser>
): Promise<{ authorization: string }> =>
  await signIn(args[0], await createUser(...args))

/** Adds another user, and gives back what they sign in with. */
export async function createUser(
  request: APIRequestContext,
  first_name: string,
  last_name: string
): Promise<{ email: string; password: string }> {
  const email = `${first_name}-${Date.now()}@example.com`.toLowerCase()
  const user = { email, password: "supersecret" }
  const { invite } = await answerOf(
    request.post("/admin/invites", {
      data: { email },
      headers: await signIn(request),
    })
  )
  const { token } = await answerOf(
    request.post("/auth/user/emailpass/register", { data: user })
  )
  await answerOf(
    request.post(`/admin/invites/accept?token=${invite.token}`, {
      data: { email, first_name, last_name },
      headers: { authorization: `Bearer ${token}` },
    })
  )
  return user
}

/** Whether it changes an entry. A token for the preview is posted too. */
const isChange = (request: Request) => {
  const { pathname } = new URL(request.url())
  return (
    request.method() !== "GET" &&
    pathname.startsWith(ENTRIES) &&
    !pathname.endsWith("/preview-token")
  )
}

/** Lets the next change reach the server, but not its answer the browser. */
export async function loseNextAnswer(page: Page) {
  let isLost = false
  await page.route(`**${ENTRIES}**`, async (route) => {
    if (!isChange(route.request()) || isLost) {
      await route.fallback()
      return
    }
    isLost = true
    await route.fetch()
    await route.abort("connectionreset")
  })
}

/** Waits until a save would have been sent, if there were anything to save. */
export const waitPastSave = (page: Page) => page.waitForTimeout(2 * SAVE_DELAY)
/** Waits until saving would have been tried again after a lost connection. */
export const waitPastRetry = (page: Page) =>
  page.waitForTimeout(1.5 * FIRST_RETRY_DELAY)
/** Waits until what is typed next is a change of its own for the undo. */
export const waitPastUndo = (page: Page) =>
  page.waitForTimeout(UNDO_PAUSE + 200)

/** The changes that the browser sends, by their path. */
export function watchChanges(page: Page): string[] {
  const sent: string[] = []
  page.on("request", (request) => {
    if (isChange(request)) {
      sent.push(new URL(request.url()).pathname)
    }
  })
  return sent
}

/** Holds each change back until it is let through, one by one. */
export async function holdChanges(page: Page) {
  const waiting: (() => void)[] = []
  let count = 0
  await page.route(`**${ENTRIES}**`, async (route) => {
    if (isChange(route.request())) {
      count++
      await new Promise<void>((resolve) => waiting.push(resolve))
    }
    await route.continue()
  })
  return {
    /** How many were sent so far. */
    count: () => count,
    letOneThrough: async () => {
      await expect.poll(() => waiting.length).toBeGreaterThan(0)
      waiting.shift()!()
    },
  }
}

/** A finger, as the browser sees one: it scrolls unless something prevents it. */
export async function putFinger(page: Page, from: { x: number; y: number }) {
  const client = await page.context().newCDPSession(page)
  let at = from
  const send = (type: "touchStart" | "touchMove" | "touchEnd") =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [at],
    })
  await send("touchStart")
  return {
    moveBy: async (x: number, y: number) => {
      const start = at
      for (let step = 1; step <= 10; step++) {
        at = { x: start.x + (x * step) / 10, y: start.y + (y * step) / 10 }
        await send("touchMove")
        await page.waitForTimeout(20)
      }
    },
    lift: () => send("touchEnd"),
  }
}
