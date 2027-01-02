/** Choosing the products or the collection of a Product grid. */
import type { Locator, Page } from "@playwright/test"
import {
  addUser,
  alert,
  answerOf,
  button,
  changesDialog,
  editor,
  ENTRIES,
  expectLive,
  field,
  holdChanges,
  PATH,
  progress,
  publishPage,
  tapHeight,
  toggle,
  watchChanges,
} from "./editor"
import {
  chooseProducts,
  chosenProduct,
  chosenProducts,
  collectionField,
  collectionOption,
  collections,
  editProducts,
  pickerAction,
  productPicker,
  productSearch,
  productTick,
  source,
  test,
} from "./products"
import { expect, openAdmin, PHONE, setLocales } from "./test"

const action = (page: Page, name: string) =>
  page.getByRole("menuitem", { name })
const listed = (page: Page) =>
  productPicker(page)
    .getByRole("list", { name: "Products" })
    .getByRole("listitem")
const count = (page: Page) =>
  productPicker(page).getByRole("status").filter({ hasText: "chosen" })
const problems = (page: Page) =>
  editor(page).getByRole("region", { name: /^Fix \d+ things? to publish$/ })

const grid = (fields: object = {}, others: object = {}) => ({
  type: "product_grid",
  fields: { heading: "New", ...fields },
  ...others,
})
const shop = (...blocks: object[]) => ({
  type: "page",
  title: "Shop",
  slug: "shop",
  blocks,
})

// Also after a test that failed.
test.afterEach(({ get, post }) => setLocales(get, post))

test("products are chosen, moved and taken out", async ({
  page,
  get,
  post,
  makeProducts,
}) => {
  const [sheet, towel, apron] = await makeProducts("Sheet", "Towel", "Apron")
  const { entry } = await post(ENTRIES, shop())
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.products
  await openAdmin(page, `${PATH}/${entry.id}`)

  await button(page, "Add block").click()
  await page
    .getByRole("dialog", { name: "Add a block" })
    .getByRole("button", { name: "Product grid" })
    .click()
  await expect(field(page, "Heading")).toBeFocused()
  await expect(source(page, "Chosen products")).toBeChecked()
  await expect(source(page, "Chosen products")).toHaveAccessibleDescription(
    "You pick them and set their order"
  )
  await expect(field(page, "Limit")).toHaveValue("8")
  await expect(field(page, "Limit")).toHaveAccessibleDescription(
    "How many products to show at most"
  )
  await toggle(page, "Product grid").click()
  await expect(editor(page).getByText("No products")).toBeVisible()
  await toggle(page, "Product grid").click()

  // In the order of the ticks, and not in that of the list.
  await chooseProducts(page).click()
  await expect(productSearch(page)).toBeFocused()
  await productTick(page, "Towel").click()
  // All of the row counts.
  await listed(page).filter({ hasText: "Apron" }).click()
  await expect(count(page)).toHaveText("2 chosen")
  await pickerAction(page, "Save").click()
  await expect(productPicker(page)).toBeHidden()
  await expect(chosenProducts(page)).toHaveText(["Towel", "Apron"])
  await expect(editProducts(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([towel, apron])

  // With the keyboard only. Those that are there keep their place.
  await page.keyboard.press("Enter")
  await expect(productSearch(page)).toBeFocused()
  await expect(productTick(page, "Towel")).toBeChecked()
  await expect(productTick(page, "Sheet")).not.toBeChecked()
  await page.keyboard.type("Sheet")
  await expect(listed(page)).toHaveCount(1)
  await productTick(page, "Sheet").focus()
  await page.keyboard.press("Space")
  await expect(productTick(page, "Sheet")).toBeChecked()
  await pickerAction(page, "Save").focus()
  await page.keyboard.press("Enter")
  await expect(chosenProducts(page)).toHaveText(["Towel", "Apron", "Sheet"])
  await expect(editProducts(page)).toBeFocused()

  // The menu says why a product cannot go further.
  await chosenProduct(page, "Towel").click()
  await expect(action(page, "Move earlier")).toBeDisabled()
  await expect(action(page, "Move earlier")).toContainText(
    "This is the first one."
  )
  await page.keyboard.press("Escape")
  await expect(chosenProduct(page, "Towel")).toBeFocused()
  await chosenProduct(page, "Sheet").click()
  await expect(action(page, "Move later")).toBeDisabled()
  await action(page, "Move earlier").click()
  await expect(chosenProducts(page)).toHaveText(["Towel", "Sheet", "Apron"])
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await expect(editor(page).getByText("Sheet is now 2 of 3.")).toBeAttached()
  await page.keyboard.press("Alt+ArrowUp")
  await expect(chosenProducts(page)).toHaveText(["Sheet", "Towel", "Apron"])
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await page.keyboard.press("Alt+ArrowDown")
  await page.keyboard.press("Alt+ArrowDown")
  await expect(chosenProducts(page)).toHaveText(["Towel", "Apron", "Sheet"])
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([towel, apron, sheet])

  // Each one gives the focus to the next, and the last one to the button.
  await chosenProduct(page, "Apron").click()
  await action(page, "Remove").click()
  await expect(chosenProducts(page)).toHaveText(["Towel", "Sheet"])
  await expect(chosenProduct(page, "Sheet")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(action(page, "Move earlier")).toBeFocused()
  await page.keyboard.press("End")
  await expect(action(page, "Remove")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(chosenProducts(page)).toHaveText(["Towel"])
  await expect(chosenProduct(page, "Towel")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")

  await page.reload()
  await expect(editor(page).getByText("1 product", { exact: true })).toBeVisible()
  await toggle(page, "Product grid").click()
  await expect(chosenProducts(page)).toHaveText(["Towel"])
  await chosenProduct(page, "Towel").click()
  await action(page, "Remove").click()
  await expect(chooseProducts(page)).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toEqual([])
})

test("a choice stays over pages, searches, filters and an order, up to 100", async ({
  page,
  get,
  post,
  makeProducts,
  makeCollection,
}) => {
  const linen = await makeCollection("Linen")
  const names = Array.from(
    { length: 103 },
    (_, n) => `Item ${String(n + 1).padStart(3, "0")}`
  )
  const ids = await makeProducts(
    ...names,
    { title: "Item draft", status: "draft" },
    { title: "Item linen", collection_id: linen }
  )
  const { entry } = await post(
    ENTRIES,
    shop(grid({ products: ids.slice(0, 95), limit: 100 }))
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await expect(editor(page).getByText("New, 95 products")).toBeVisible()
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveCount(95)
  await expect(chosenProducts(page).last()).toHaveText("Item 095")
  await editProducts(page).click()

  await productSearch(page).fill("Item")
  await expect(productPicker(page).getByText("of 105 results")).toBeVisible()
  await expect(listed(page)).toHaveCount(10)
  const next = pickerAction(page, "Next")
  await next.click()
  await expect(productTick(page, "Item 011")).toBeChecked()
  await productTick(page, "Item 011").click()
  await expect(count(page)).toHaveText("94 chosen")

  // From the end, where a draft and a collection are named.
  await pickerAction(page, "Sort").click()
  await page.getByRole("menuitemradio", { name: /^Descending/ }).click()
  await page.keyboard.press("Escape")
  await expect(listed(page).nth(0)).toHaveText("Item linenLinen")
  await expect(listed(page).nth(1)).toHaveText("Item draftDraft")
  await expect(productTick(page, "Item draft")).toHaveAccessibleDescription(
    "Draft"
  )
  await productTick(page, "Item draft").click()
  await productTick(page, "Item 103").click()
  await next.click()
  await expect(productTick(page, "Item 095")).toBeChecked()
  await productSearch(page).fill("Item 10")
  // With "Item 010", because Medusa looks inside words too.
  await expect(listed(page)).toHaveCount(5)
  await expect(productTick(page, "Item 103")).toBeChecked()
  await productTick(page, "Item 100").click()
  await productSearch(page).fill("")

  // Only drafts, and among them the one that was ticked.
  await pickerAction(page, "Add filter").click()
  await page.getByRole("menuitem", { name: "Status" }).click()
  await page.getByRole("button", { name: "Draft", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(productTick(page, "Item draft")).toBeChecked()
  await expect(productTick(page, "Item linen")).toHaveCount(0)
  await pickerAction(page, "Clear all").click()

  await productSearch(page).fill("Item 09")
  for (const name of ["Item 096", "Item 097", "Item 098"]) {
    await productTick(page, name).click()
  }
  // No more than that, and it says so.
  await expect(count(page)).toContainText("100 chosen")
  await expect(count(page)).toContainText("There can be at most 100 here.")
  await expect(productTick(page, "Item 099")).toBeDisabled()
  await expect(productTick(page, "Item 099")).toHaveAccessibleDescription(
    "There can be at most 100 here."
  )
  await productTick(page, "Item 098").click()
  await expect(productTick(page, "Item 099")).toBeEnabled()
  await productTick(page, "Item 099").click()
  await pickerAction(page, "Save").click()

  await expect(chosenProducts(page)).toHaveCount(100)
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  const of = (name: string) => ids[names.indexOf(name)]
  expect(draft.blocks[0].fields.products).toEqual([
    ...ids.slice(0, 95).filter((id) => id !== of("Item 011")),
    ids[103],
    ...["Item 103", "Item 100", "Item 096", "Item 097", "Item 099"].map(of),
  ])
})

test("a drawer that is cancelled changes nothing, and asks nothing", async ({
  page,
  post,
  makeProducts,
}) => {
  const [sheet] = await makeProducts("Sheet", "Towel")
  const { entry } = await post(ENTRIES, shop(grid({ products: [sheet] })))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText(["Sheet"])
  const sent = watchChanges(page)

  for (const leave of [
    () => pickerAction(page, "Cancel").click(),
    () => page.keyboard.press("Escape"),
  ]) {
    await editProducts(page).click()
    await productTick(page, "Towel").click()
    await productTick(page, "Sheet").click()
    await expect(count(page)).toHaveText("1 chosen")
    await leave()
    await expect(productPicker(page)).toBeHidden()
    await expect(page.getByRole("alertdialog")).toBeHidden()
    await expect(chosenProducts(page)).toHaveText(["Sheet"])
    await expect(editProducts(page)).toBeFocused()
  }
  await page.waitForTimeout(1_000)
  expect(sent).toEqual([])
})

test("a collection is found by its name, and each source keeps its choice", async ({
  page,
  get,
  post,
  makeProducts,
  makeCollection,
}) => {
  const [sheet, towel] = await makeProducts("Sheet", "Towel")
  for (let n = 1; n <= 21; n++) {
    await makeCollection(`Season ${String(n).padStart(2, "0")}`)
  }
  const winter = await makeCollection("Winter")
  const { entry } = await post(
    ENTRIES,
    shop(grid({ products: [towel, sheet] }))
  )
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()

  // With the arrow keys, as every choice between cards. A card is ticked only
  // while the key is still down, as it is for a person.
  await source(page, "Chosen products").focus()
  await page.keyboard.press("ArrowDown", { delay: 100 })
  await expect(source(page, "A collection")).toBeChecked()
  await expect(source(page, "A collection")).toBeFocused()
  await expect(chosenProducts(page)).toHaveCount(0)
  await expect(editProducts(page)).toHaveCount(0)

  await collectionField(page, "Choose a collection").click()
  const search = collections(page).getByRole("searchbox")
  await expect(search).toBeFocused()
  await expect(collections(page)).toContainText(/\d+ more. Search for/)
  await expect(collectionOption(page, "Winter")).toHaveCount(0)
  await page.keyboard.type("wint")
  await expect(collections(page).getByRole("button")).toHaveText(["Winter"])
  await page.keyboard.press("ArrowDown")
  await expect(collectionOption(page, "Winter")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(collections(page)).toBeHidden()
  await expect(collectionField(page, "Winter")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toMatchObject({
    source: "collection",
    products: [towel, sheet],
    collection: winter,
  })

  // Leaving the list keeps the choice, and the editor.
  await page.keyboard.press("Enter")
  await expect(search).toBeFocused()
  await page.keyboard.type("nothing like it")
  await expect(collections(page)).toContainText(
    "No collection matches your search."
  )
  await page.keyboard.press("Escape")
  await expect(collections(page)).toBeHidden()
  await expect(collectionField(page, "Winter")).toBeFocused()

  await source(page, "Chosen products").click()
  await expect(chosenProducts(page)).toHaveText(["Towel", "Sheet"])
  await expect(collectionField(page, "Winter")).toHaveCount(0)
  await source(page, "A collection").click()
  await expect(collectionField(page, "Winter")).toBeVisible()
  await button(page, "Remove: Collection").click()
  await expect(collectionField(page, "Choose a collection")).toBeFocused()
  await expect(progress(page)).toHaveText("Saved")
  expect((await stored()).collection).toBe("")
})

test("a refused publish leads to what is missing, and to each product that is gone", async ({
  page,
  post,
  remove,
  makeProducts,
  makeCollection,
}) => {
  const ids = await makeProducts("Sheet", "Towel", "Apron")
  const winter = await makeCollection("Winter")
  const { entry } = await post(
    ENTRIES,
    shop(
      grid({ heading: "Empty" }),
      grid({ heading: "None", source: "collection" }),
      grid({ heading: "Gone", products: ids }),
      grid({ heading: "Cold", source: "collection", collection: winter })
    )
  )
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: Gone").click()
  await expect(chosenProducts(page)).toHaveText(["Sheet", "Towel", "Apron"])
  // While the editor is open, so that one has a name that is known.
  await remove(`/admin/products/${ids[0]}`)
  await remove(`/admin/products/${ids[2]}`)
  await remove(`/admin/collections/${winter}`)
  await publishPage(page)

  await expect(problems(page).getByRole("listitem")).toHaveText([
    "Product grid (Empty): choose at least one product",
    "Product grid (None): choose a collection",
    "Product grid (Gone), Chosen products, Sheet (deleted): This product doesn’t exist any more. Remove it.",
    "Product grid (Gone), Chosen products, Apron (deleted): This product doesn’t exist any more. Remove it.",
    "Product grid (Cold), Collection, Deleted collection: This collection doesn’t exist any more. Choose another one.",
  ])
  await expect(chosenProducts(page)).toHaveText([
    "Sheet (deleted)",
    "Towel",
    "Apron (deleted)",
  ])
  const lead = async (name: RegExp, target: Locator) => {
    await problems(page).getByRole("button", { name }).click()
    await expect(target).toBeFocused()
  }

  await lead(/Apron/, chosenProduct(page, "Apron (deleted)"))
  await chosenProduct(page, "Apron (deleted)").click()
  await action(page, "Remove").click()
  await expect(problems(page).getByRole("listitem")).toHaveCount(4)
  await expect(editProducts(page)).toHaveAccessibleDescription(
    "A product here doesn’t exist any more. Remove it."
  )
  await lead(/Sheet/, chosenProduct(page, "Sheet (deleted)"))
  await chosenProduct(page, "Sheet (deleted)").click()
  await action(page, "Remove").click()
  await expect(chosenProducts(page)).toHaveText(["Towel"])
  await toggle(page, "Product grid: Gone").click()

  await lead(/\(Cold\)/, collectionField(page, "Deleted collection"))
  await button(page, "Remove: Collection").click()
  await expect(problems(page).getByRole("listitem")).toHaveCount(2)
  // Without the source, its problem is gone too.
  await source(page, "Chosen products").click()
  await chooseProducts(page).click()
  await productTick(page, "Towel").click()
  await pickerAction(page, "Save").click()
  await toggle(page, "Product grid: Cold").click()

  await lead(/\(None\)/, collectionField(page, "Choose a collection"))
  await expect(
    collectionField(page, "Choose a collection")
  ).toHaveAccessibleDescription("Choose a collection")
  await source(page, "Chosen products").click()
  await chooseProducts(page).click()
  await productTick(page, "Towel").click()
  await pickerAction(page, "Save").click()
  await toggle(page, "Product grid: None").click()

  await lead(/\(Empty\)/, chooseProducts(page))
  await expect(chooseProducts(page)).toHaveAccessibleDescription(
    "Choose at least one product"
  )
  await page.keyboard.press("Enter")
  await productTick(page, "Towel").click()
  await pickerAction(page, "Save").click()
  await expect(problems(page)).toBeHidden()

  await publishPage(page)
  await expectLive(page, "Shop")

  // Opened again, nobody knows what a deleted one was called.
  const { entry: other } = await post(ENTRIES, {
    ...shop(grid({ products: ids })),
    slug: "other",
  })
  await page.goto(`/app${PATH}/${other.id}`)
  await page.reload()
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText([
    "Deleted product",
    "Towel",
    "Deleted product",
  ])
})

test("each refused publish finds out again which products are gone", async ({
  page,
  post,
  remove,
  makeProducts,
}) => {
  const ids = await makeProducts("Sheet", "Towel", "Apron")
  const { entry } = await post(ENTRIES, shop(grid({ products: ids })))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await expect(chosenProducts(page)).toHaveText(["Sheet", "Towel", "Apron"])

  await remove(`/admin/products/${ids[0]}`)
  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveCount(1)
  await expect(chosenProducts(page)).toHaveText([
    "Sheet (deleted)",
    "Towel",
    "Apron",
  ])

  // The first one is still there, so the field was refused all the time.
  await remove(`/admin/products/${ids[2]}`)
  await publishPage(page)
  await expect(problems(page).getByRole("listitem")).toHaveCount(2)
  await expect(chosenProducts(page)).toHaveText([
    "Sheet (deleted)",
    "Towel",
    "Apron (deleted)",
  ])
})

test("a draft product can be chosen and published", async ({
  page,
  post,
  makeProducts,
}) => {
  await makeProducts({ title: "Secret towel", status: "draft" })
  const { entry } = await post(ENTRIES, shop(grid()))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await chooseProducts(page).click()
  await expect(productPicker(page)).toContainText(
    "stay hidden there until they are available."
  )
  await expect(
    listed(page).filter({ hasText: "Secret towel" })
  ).toContainText("Draft")
  await productTick(page, "Secret towel").click()
  await pickerAction(page, "Save").click()
  await expect(chosenProducts(page)).toHaveText(["Secret towel"])
  await publishPage(page)
  await expectLive(page, "Shop")
})

test("names and lists that cannot be loaded lose no choice", async ({
  page,
  get,
  post,
  makeProducts,
  makeCollection,
}) => {
  const products = await makeProducts("Sheet", "Towel")
  const collection = await makeCollection("Winter")
  const { entry } = await post(
    ENTRIES,
    shop(
      grid({ products }),
      grid({ heading: "Cold", source: "collection", collection })
    )
  )
  // As Medusa answers a user whose role may not see them.
  let isRefused = true
  for (const path of ["products", "collections"]) {
    await page.route(`**/admin/${path}?**`, (route) =>
      isRefused
        ? route.fulfill({
            status: 403,
            json: { type: "forbidden", message: "Not for your role" },
          })
        : route.fallback()
    )
  }
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()

  await expect(chosenProducts(page)).toHaveText([
    "Unknown product",
    "Unknown product",
  ])
  await expect(alert(page)).toHaveText(
    "The names of the products could not be loaded. Your role in Medusa may not do this. Ask whoever manages the roles."
  )
  await field(page, "Heading").fill("Newer")
  await expect(progress(page)).toHaveText("Saved")
  await editProducts(page).click()
  await expect(productPicker(page).getByRole("alert")).toContainText(
    "The products could not be loaded"
  )
  await expect(count(page)).toHaveText("2 chosen")
  await pickerAction(page, "Save").click()
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks[0].fields).toMatchObject({ heading: "Newer", products })

  const tryAgain = button(page, "Try again")
  await tryAgain.click()
  await expect(alert(page)).toBeVisible()
  await expect(tryAgain).toBeFocused()
  isRefused = false
  await tryAgain.click()
  await expect(chosenProducts(page)).toHaveText(["Sheet", "Towel"])
  await expect(alert(page)).toHaveCount(0)
  await expect(editProducts(page)).toBeFocused()
  await toggle(page, "Product grid: Newer").click()

  isRefused = true
  await toggle(page, "Product grid: Cold").click()
  await expect(collectionField(page, "Unknown collection")).toBeVisible()
  await collectionField(page, "Unknown collection").click()
  await expect(collections(page)).toContainText(
    "The collections could not be loaded. Your role in Medusa may not do this. Ask whoever manages the roles."
  )
  isRefused = false
  await collections(page).getByRole("button", { name: "Try again" }).click()
  await expect(collectionOption(page, "Winter")).toBeVisible()
  await page.keyboard.press("Escape")
  await tryAgain.click()
  await expect(collectionField(page, "Winter")).toBeFocused()
})

test("the limit is a whole number from 1 to 100", async ({
  page,
  get,
  post,
}) => {
  const { entry } = await post(ENTRIES, shop(grid()))
  const stored = async () =>
    (await get(`${ENTRIES}/${entry.id}`)).entry.draft.blocks[0].fields.limit
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  const limit = field(page, "Limit")

  await limit.fill("12")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(12)

  for (const wrong of ["", "0", "101", "2.5", "many"]) {
    await limit.fill(wrong)
    await expect(limit).toHaveAccessibleDescription(
      "This must be a whole number from 1 to 100."
    )
    await expect(limit).toHaveValue(wrong)
    await expect(progress(page)).toHaveText("Not everything is saved")
    expect(await stored()).toBe(12)
    await limit.fill("12")
    await expect(limit).toHaveAccessibleDescription("How many products to show at most")
  }
  await limit.fill("100")
  await expect(progress(page)).toHaveText("Saved")
  expect(await stored()).toBe(100)
})

test("a language has only the heading", async ({
  page,
  get,
  post,
  makeProducts,
}) => {
  await setLocales(get, post, "de-DE")
  const products = await makeProducts("Sheet")
  const { entry } = await post(ENTRIES, shop(grid({ products })))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await editor(page).getByRole("combobox", { name: "Language" }).click()
  await page.getByRole("option", { name: /^German/ }).click()
  await toggle(page, "Product grid: New").click()

  await field(page, "Heading").fill("Neu")
  await expect(editor(page).getByRole("radio")).toHaveCount(0)
  await expect(chosenProducts(page)).toHaveCount(0)
  await expect(editProducts(page)).toHaveCount(0)
  await expect(field(page, "Limit")).toHaveCount(0)
  await expect(progress(page)).toHaveText("Saved")
  const { draft } = (await get(`${ENTRIES}/${entry.id}`)).entry
  expect(draft.blocks[0]).toMatchObject({
    fields: { heading: "New", products },
    translations: { "de-DE": { heading: { value: "Neu", original: "New" } } },
  })
})

test("after a conflict, the changes name the products and the collection", async ({
  page,
  request,
  post,
  makeProducts,
  makeCollection,
}) => {
  const [sheet] = await makeProducts("Sheet", "Towel")
  await makeCollection("Winter")
  const { entry } = await post(ENTRIES, shop(grid({ products: [sheet] })))
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  await answerOf(
    request.post(`${ENTRIES}/${entry.id}`, {
      data: { revision: 1, title: "Theirs", slug: "shop" },
      headers: await addUser(request, "Jane", "Doe"),
    })
  )

  // The refusal comes once all of it is changed.
  const changes = await holdChanges(page)
  await editProducts(page).click()
  await productTick(page, "Towel").click()
  await pickerAction(page, "Save").click()
  await chosenProduct(page, "Towel").focus()
  await page.keyboard.press("Alt+ArrowUp")
  await field(page, "Limit").fill("4")
  await source(page, "A collection").click()
  await collectionField(page, "Choose a collection").click()
  await collectionOption(page, "Winter").click()
  await expect(collections(page)).toBeHidden()
  await changes.letOneThrough()

  await expect(changesDialog(page).getByRole("listitem")).toHaveText([
    /Products\s*A collection/,
    /Chosen products\s*Towel, Sheet/,
    /Collection\s*Winter/,
    /Limit\s*4/,
  ])
})

test("on a phone, the field and the drawer fit and are large enough for a finger", async ({
  page,
  post,
  makeProducts,
  makeCollection,
}) => {
  const long =
    "A linen tablecloth for a table with room for twelve people, washed and undyed"
  const ids = await makeProducts(long, "Sheet", {
    title: "Secret towel",
    status: "draft",
  })
  await makeCollection("Winter")
  const { entry } = await post(
    ENTRIES,
    shop(grid({ products: ids.slice(0, 2) }))
  )
  await page.setViewportSize(PHONE)
  await openAdmin(page, `${PATH}/${entry.id}`)
  await toggle(page, "Product grid: New").click()
  const isInside = async (...parts: Locator[]) => {
    for (const part of parts) {
      await part.scrollIntoViewIfNeeded()
      const box = (await part.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      expect(await tapHeight(part)).toBeGreaterThanOrEqual(44)
    }
  }

  await isInside(
    source(page, "Chosen products"),
    source(page, "A collection"),
    chosenProduct(page, long),
    chosenProduct(page, "Sheet"),
    editProducts(page),
    field(page, "Limit")
  )
  await editProducts(page).click()
  await isInside(
    listed(page).filter({ hasText: long }).locator("label"),
    listed(page).filter({ hasText: "Secret towel" }).locator("label"),
    pickerAction(page, "Cancel"),
    pickerAction(page, "Save")
  )
  const isTooWide = (part: Locator) =>
    part.evaluate((element) => element.scrollWidth > element.clientWidth)
  expect(
    await isTooWide(productPicker(page).locator(".sfs-drawer-body"))
  ).toBe(false)
  await listed(page).filter({ hasText: "Secret towel" }).click()
  await pickerAction(page, "Save").click()
  await expect(chosenProducts(page)).toHaveCount(3)

  await source(page, "A collection").click()
  await isInside(collectionField(page, "Choose a collection"))
  await collectionField(page, "Choose a collection").click()
  await isInside(collectionOption(page, "Winter"))
  await collectionOption(page, "Winter").click()
  await expect(collections(page)).toBeHidden()
  await isInside(
    collectionField(page, "Winter"),
    button(page, "Remove: Collection")
  )
  expect(await isTooWide(editor(page))).toBe(false)
})
