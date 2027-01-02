/** The contact form of the example storefront. */
import type { Page } from "@playwright/test"
import { ENTRIES } from "./editor"
import { previewAddress } from "./preview"
import { test as base } from "./products"
import { expect, setLocales } from "./test"

const DE = "de-DE"
const MESSAGE = "Do you still make the striped cushion?\n\nIn blue?"

const form = (others: object = {}) => ({
  type: "contact_form",
  fields: {
    heading: "Write to us",
    intro: "We answer within a day.",
    success_message: "Thank you.\nWe will write soon.",
  },
  ...others,
})

const test = base.extend<{
  /** Creates a page with one form, and gives back its id. */
  createPage: () => Promise<string>
  /** The same, published and opened as a visitor. */
  openPage: () => Promise<string>
  messages: () => Promise<any[]>
}>({
  createPage: async ({ post }, use) => {
    await use(async () => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title: "Contact us",
        slug: "contact",
        blocks: [form()],
      })
      return entry.id
    })
  },
  openPage: async ({ createPage, page, post }, use) => {
    await use(async () => {
      const id = await createPage()
      await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
      await page.goto(`${process.env.BROWSER_TEST_STOREFRONT_URL}/contact`)
      return id
    })
  },
  messages: async ({ sql }, use) => {
    await use(() => sql("select * from storefront_studio_form_submission"))
  },
})

const field = (page: Page, name: "Name" | "Email" | "Message") =>
  page.getByRole("textbox", { name, exact: true })
const send = (page: Page) => page.getByRole("button", { name: "Send" })
async function fillIn(page: Page) {
  await field(page, "Name").fill("Ilze Kalniņa")
  await field(page, "Email").fill("ilze@example.com")
  await field(page, "Message").fill(MESSAGE)
}

test("a message is sent with the keyboard alone", async ({
  page,
  openPage,
  messages,
}) => {
  const id = await openPage()
  await expect(page.getByText("We answer within a day.")).toBeVisible()

  await field(page, "Name").focus()
  await page.keyboard.type("Ilze Kalniņa")
  await page.keyboard.press("Tab")
  await page.keyboard.type("ilze@example.com")
  await page.keyboard.press("Tab")
  await page.keyboard.type(MESSAGE)
  // Past the trap, which is in between.
  await page.keyboard.press("Tab")
  await expect(send(page)).toBeFocused()
  await page.keyboard.press("Enter")

  // It has the focus, so a screen reader says it.
  const thanks = page.getByText("Thank you.")
  await expect(thanks).toBeFocused()
  await expect(thanks).toHaveText("Thank you.\nWe will write soon.")
  await expect(send(page)).toHaveCount(0)
  expect(await messages()).toMatchObject([
    {
      name: "Ilze Kalniņa",
      email: "ilze@example.com",
      message: MESSAGE,
      entry_id: id,
      entry_title: "Contact us",
      locale: null,
      sales_channel_id: expect.any(String),
    },
  ])
})

test("what is wrong is said at each field", async ({
  page,
  openPage,
  messages,
}) => {
  await openPage()
  await field(page, "Email").fill("ilze@example")
  await field(page, "Message").fill(MESSAGE)
  await send(page).click()

  await expect(field(page, "Name")).toHaveAccessibleDescription(
    "Enter your name."
  )
  await expect(field(page, "Name")).toBeFocused()
  await expect(field(page, "Email")).toHaveAccessibleDescription(
    "Enter an email address, such as name@example.com."
  )
  await expect(field(page, "Email")).toHaveAttribute("aria-invalid", "true")
  await expect(field(page, "Message")).toHaveAttribute("aria-invalid", "false")
  // Nothing has to be written again.
  await expect(field(page, "Email")).toHaveValue("ilze@example")
  await expect(field(page, "Message")).toHaveValue(MESSAGE)
  expect(await messages()).toEqual([])

  await field(page, "Name").fill("Ilze")
  await field(page, "Email").fill("ilze@example.com")
  await send(page).click()
  await expect(page.getByText("Thank you.")).toBeVisible()
  expect(await messages()).toHaveLength(1)
})

test("a message that did not arrive can be sent again", async ({
  page,
  openPage,
  messages,
  post,
}) => {
  const id = await openPage()
  await fillIn(page)
  const failure = page.getByText(
    "Your message could not be sent. Please try again."
  )

  // The visitor is offline.
  const address = `${process.env.BROWSER_TEST_STOREFRONT_URL}/contact`
  await page.route(address, (route) => route.abort())
  await send(page).click()
  await expect(failure).toBeFocused()
  await expect(field(page, "Message")).toHaveValue(MESSAGE)
  await page.unroute(address)

  // The page went offline in the meantime.
  await post(`${ENTRIES}/${id}/unpublish`, {})
  await send(page).click()
  await expect(send(page)).toBeEnabled()
  await expect(failure).toBeFocused()
  await expect(field(page, "Message")).toHaveValue(MESSAGE)
  expect(await messages()).toEqual([])

  await post(`${ENTRIES}/${id}/publish`, { revision: 1 })
  await send(page).click()
  await expect(page.getByText("Thank you.")).toBeFocused()
  expect(await messages()).toHaveLength(1)
})

test("a form at its limit asks to try again later", async ({
  page,
  openPage,
  messages,
  sql,
}) => {
  const id = await openPage()
  await sql(
    `insert into storefront_studio_form_submission
       (id, entry_id, entry_type, block_id, name, email, message)
     select 'sfmessage_' || n, entry_id, 'page', id, 'A', 'a@example.com', 'Hi'
     from storefront_studio_contact_form, generate_series(1, 60) n
     where entry_id = '${id}'`
  )
  await fillIn(page)
  await send(page).click()

  await expect(
    page.getByText(
      "This form has received too many messages. Please try again later."
    )
  ).toBeFocused()
  await expect(field(page, "Message")).toHaveValue(MESSAGE)
  expect(await messages()).toHaveLength(60)
})

test("a bot that fills in every field is told the same", async ({
  page,
  openPage,
  messages,
}) => {
  await openPage()
  const trap = page.locator("input[name=website]")
  await expect(trap).not.toBeInViewport()
  await expect(page.getByRole("textbox")).toHaveCount(3)
  await fillIn(page)
  await trap.fill("https://spam.example.com")
  await send(page).click()

  await expect(page.getByText("Thank you.")).toBeVisible()
  expect(await messages()).toEqual([])
})

test("a message has the language of the form", async ({
  page,
  get,
  post,
  makeProducts,
  messages,
}) => {
  const { sales_channels } = await get("/admin/sales-channels")
  const [product_id] = await makeProducts({
    title: "Towel",
    handle: "towel",
    sales_channels: [{ id: sales_channels[0].id }],
    variants: [
      {
        title: "M",
        options: { Size: "M" },
        prices: [{ amount: 25, currency_code: "eur" }],
      },
    ],
  })
  await setLocales(get, post, "en-US", DE)
  try {
    const { entry } = await post(ENTRIES, { type: "product", product_id })
    await post(`${ENTRIES}/${entry.id}`, {
      revision: 1,
      fields: {
        description: JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Soft" }] },
          ],
        }),
      },
      blocks: [
        form({
          translations: {
            [DE]: { success_message: { value: "Vielen Dank." } },
          },
        }),
      ],
    })
    await post(`${ENTRIES}/${entry.id}/publish`, { revision: 2 })

    await page.goto(
      `${process.env.BROWSER_TEST_STOREFRONT_URL}/de/products/towel`
    )
    await fillIn(page)
    await send(page).click()
    await expect(page.getByText("Vielen Dank.")).toBeVisible()
    expect(await messages()).toMatchObject([
      { locale: DE, entry_type: "product", entry_title: "Towel" },
    ])
  } finally {
    await setLocales(get, post)
  }
})

test("the preview shows the form, which cannot be sent there", async ({
  page,
  createPage,
  post,
}) => {
  const id = await createPage()
  const { token } = await post(`${ENTRIES}/${id}/preview-token`, {})
  await page.goto(previewAddress({ type: "page", id, token }))

  await expect(
    page.getByRole("heading", { name: "Write to us" })
  ).toBeVisible()
  await expect(send(page)).toBeDisabled()
  await expect(
    page.getByText("Visitors can send this once it is published.")
  ).toBeVisible()
})
