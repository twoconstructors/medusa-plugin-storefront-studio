/** The settings of single sales channels, beside the default ones. */
import type { Page, Request, Route } from "@playwright/test"
import {
  answerOf,
  ENTRIES,
  loseNextAnswer,
  prompt,
  publishSummary,
  summary,
  tapHeight,
  watchChanges,
} from "./editor"
import {
  addButton,
  addDrawer,
  address,
  alert,
  button,
  channelField,
  choice,
  chooseChannel,
  chooseSet,
  createButton,
  expectLive,
  field,
  FIRST_CHANNEL,
  form,
  OWN_SET,
  PATH,
  progress,
  setMenu,
  social,
  test,
  toast,
  tooWide,
  usage,
} from "./settings"
import { expect, openAdmin, PHONE, setLocales, signIn } from "./test"

const DE = "de-DE"
const CHANNELS = "**/admin/sales-channels?**"

const start = (page: Page, name: string) =>
  addDrawer(page).getByRole("radio", { name })
const failure = (page: Page) => addDrawer(page).getByRole("alert")
const setPath = (id: string) => `${PATH}/${id}`

async function openMenu(page: Page) {
  await setMenu(page).click()
  return page.getByRole("menuitem", { name: /^Delete these settings/ })
}

/** Medusa's roles are a licensed feature, so this is what it would answer. */
const forbidChannels = (page: Page) =>
  page.route(CHANNELS, (route) =>
    route.fulfill({
      status: 403,
      json: { type: "forbidden", message: "Forbidden" },
    })
  )

test("a store with one sales channel sees no choice", async ({
  page,
  makeLive,
}) => {
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)

  await expect(field(page, "Site name")).toHaveValue("Baltic")
  for (const part of [
    choice(page),
    usage(page),
    addButton(page),
    setMenu(page),
  ]) {
    await expect(part).toHaveCount(0)
  }
})

test.describe("in a store with languages", () => {
  test.beforeEach(({ get, post }) => setLocales(get, post, DE))
  test.afterEach(({ get, post }) => setLocales(get, post))

  test("a copy of the default settings goes its own way", async ({
    page,
    get,
    makeChannel,
    makeLive,
    visit,
  }) => {
    await makeChannel("Pop-up shop")
    await makeChannel("Wholesale")
    const link = "https://x.example.com/linen"
    const defaultId = await makeLive(
      { site_name: "Baltic", phone: "112", social_links: [social("x", link)] },
      { translations: { [DE]: { fields: { site_name: { value: "Ostsee" } } } } }
    )
    await openAdmin(page, PATH)
    await expect(choice(page)).toHaveText("Default settings")
    await expect(usage(page)).toHaveText(
      `Used by ${FIRST_CHANNEL}, Pop-up shop and Wholesale.`
    )

    await addButton(page).click()
    await expect(start(page, "A copy of the default settings")).toBeChecked()
    for (const text of [
      "Texts and translations are copied once",
      "The channel uses only its own settings from now on. Later changes to the default don’t reach it, and a field you leave empty stays empty.",
      "Nothing changes on the storefront until you publish the new settings.",
    ]) {
      await expect(addDrawer(page)).toContainText(text)
    }
    await expect(createButton(page)).toBeDisabled()
    await chooseChannel(page, "Pop-up shop")
    await createButton(page).click()

    await expect(page).toHaveURL(OWN_SET)
    await expect(page).toHaveTitle("Site settings - Medusa")
    await expect(
      toast(page, "The settings for Pop-up shop were created")
    ).toBeVisible()
    await expect(addDrawer(page)).toBeHidden()
    await expect(choice(page)).toHaveText("Pop-up shop")
    await expect(choice(page)).toBeFocused()
    await expect(usage(page)).toHaveText(
      "Not published yet. Until then, Pop-up shop uses the default settings."
    )
    await expect(field(page, "Site name")).toHaveValue("Baltic")
    await expect(address(page, "X")).toHaveValue(link)
    const ownId = page.url().split("/").at(-1)!
    const read = async (id: string) =>
      (await get(`${ENTRIES}/${id}`)).entry.draft
    const [own, original] = [await read(ownId), await read(defaultId)]
    expect(own.translations[DE].fields.site_name.value).toBe("Ostsee")
    expect(own.fields.social_links[0].id).not.toBe(
      original.fields.social_links[0].id
    )

    // What is changed in one stays there.
    await field(page, "Site name").fill("Baltic pop-up")
    await button(page, "Publish").click()
    await expect(summary(page)).toHaveAccessibleName(
      "Publish the settings for Pop-up shop"
    )
    await expect(summary(page)).toContainText(
      "Goes live at once in Pop-up shop, in place of the default settings."
    )
    await publishSummary(page)
    await expectLive(page, "The settings for Pop-up shop are live")
    await expect(usage(page)).toHaveText(
      "Used only by Pop-up shop, in place of the default settings."
    )
    expect((await read(defaultId)).fields.site_name).toBe("Baltic")
    // The storefront's key is for another sales channel.
    expect((await visit()).fields.site_name).toBe("Baltic")

    await page.reload()
    await expect(field(page, "Site name")).toHaveValue("Baltic pop-up")
    await expect(choice(page)).toHaveText("Pop-up shop")
    await chooseSet(page, "Default settings")
    await expect(page).toHaveURL(`/app${PATH}`)
    await expect(field(page, "Site name")).toHaveValue("Baltic")
    await expect(choice(page)).toBeFocused()
    await expect(usage(page)).toHaveText(
      `Used by ${FIRST_CHANNEL} and Wholesale. Pop-up shop has its own.`
    )
  })
})

test("an empty set, until every sales channel has its own", async ({
  page,
  get,
  makeChannel,
  makeLive,
  makeOwn,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  const wholesale = await makeChannel("Wholesale")
  await makeLive({ site_name: "Baltic", phone: "112" })
  const wholesaleSet = await makeOwn(wholesale, { site_name: "Trade" })
  await openAdmin(page, PATH)
  // One that is not published yet changes nothing for visitors.
  await expect(usage(page)).toHaveText(
    `Used by ${FIRST_CHANNEL}, Pop-up shop and Wholesale. Wholesale has its own, which aren’t published yet.`
  )

  await addButton(page).click()
  await channelField(page).click()
  await expect(
    page.getByRole("option", { name: "Wholesale (has its own)" })
  ).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("option", { name: "Pop-up shop" }).click()
  await start(page, "Empty settings").click()
  await createButton(page).click()
  await expect(choice(page)).toHaveText("Pop-up shop")
  await expect(field(page, "Site name")).toHaveValue("")
  await expect(field(page, "Phone")).toHaveValue("")
  await expect(progress(page)).toHaveText("Saved")
  const { entries } = await get(`${ENTRIES}?type=settings`)
  expect(
    entries.map((entry: any) => entry.placements[0].sales_channel_id)
  ).toEqual(expect.arrayContaining([null, popUp, wholesale]))

  // Only one is left, so there is nothing to choose.
  await addButton(page).click()
  await expect(channelField(page)).toHaveText(FIRST_CHANNEL)
  await createButton(page).click()
  await expect(choice(page)).toHaveText(FIRST_CHANNEL)
  await expect(addButton(page)).toHaveAttribute("aria-disabled", "true")
  await expect(addButton(page)).toHaveAccessibleDescription(
    "Every sales channel has its own settings already."
  )
  await addButton(page).click({ force: true })
  await expect(addDrawer(page)).toHaveCount(0)

  await choice(page).click()
  await expect(page.getByRole("option")).toHaveText([
    "Default settings",
    FIRST_CHANNEL,
    "Pop-up shop",
    "Wholesale",
  ])
  await page.getByRole("option", { name: "Wholesale" }).click()
  await expect(page).toHaveURL(`/app${setPath(wholesaleSet)}`)
  await expect(field(page, "Site name")).toHaveValue("Trade")
})

test("without default settings there is nothing to copy, and none are made", async ({
  page,
  countSets,
  makeChannel,
}) => {
  await makeChannel("Pop-up shop")
  await openAdmin(page, PATH)
  await expect(usage(page)).toHaveText(
    `${FIRST_CHANNEL} and Pop-up shop will use these once they are published.`
  )
  await addButton(page).click()
  await expect(start(page, "A copy of the default settings")).toBeDisabled()
  await expect(addDrawer(page)).toContainText(
    "There are no default settings yet"
  )
  await expect(start(page, "Empty settings")).toBeChecked()
  await chooseChannel(page, "Pop-up shop")
  await createButton(page).click()

  await expect(usage(page)).toHaveText(
    "Not published yet. Until then, Pop-up shop has no settings."
  )
  expect(await countSets()).toBe(1)
})

test("a copy has what was typed a moment before", async ({
  page,
  make,
  makeChannel,
}) => {
  await makeChannel("Pop-up shop")
  await make({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await field(page, "Site name").fill("Baltic Linen")
  await addButton(page).click()
  await chooseChannel(page, "Pop-up shop")
  await createButton(page).click()
  await expect(page).toHaveURL(OWN_SET)
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")

  // What cannot be saved would be missing in the copy.
  await chooseSet(page, "Default settings")
  await expect(page).toHaveURL(`/app${PATH}`)
  await page.route(`**${ENTRIES}/*`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback()
  )
  const sent = watchChanges(page)
  await field(page, "Site name").fill("Lost")
  await addButton(page).click()
  await createButton(page).click()
  await expect(failure(page)).toContainText("Nothing was created")
  await expect(failure(page)).toBeFocused()
  expect(sent).not.toContain(ENTRIES)
  await page.keyboard.press("Escape")
  await expect(addButton(page)).toBeFocused()
  await expect(alert(page)).toContainText("Your changes are not saved.")
})

test("settings that someone else adds meanwhile are opened as they are", async ({
  page,
  countSets,
  makeChannel,
  makeLive,
  makeOwn,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await addButton(page).click()
  await chooseChannel(page, "Pop-up shop")
  const id = await makeOwn(popUp, { site_name: "Theirs" })
  await createButton(page).click()

  await expect(
    toast(page, "Pop-up shop has its own settings already. They are open now.")
  ).toBeVisible()
  await expect(page).toHaveURL(`/app${setPath(id)}`)
  await expect(field(page, "Site name")).toHaveValue("Theirs")
  expect(await countSets()).toBe(2)
})

test("a lost answer makes no second set", async ({
  page,
  countSets,
  makeChannel,
  makeLive,
}) => {
  await makeChannel("Pop-up shop")
  await makeChannel("Wholesale")
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await addButton(page).click()
  await chooseChannel(page, "Pop-up shop")
  await loseNextAnswer(page)
  await createButton(page).click()

  await expect(failure(page)).toContainText("Check your connection")
  await expect(failure(page)).toBeFocused()
  // They were made all the same, which the list shows now.
  await channelField(page).click()
  await expect(
    page.getByRole("option", { name: "Pop-up shop (has its own)" })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  // While the list is open, nothing else is there for a screen reader.
  await expect(channelField(page)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(addDrawer(page)).toBeHidden()
  await chooseSet(page, "Pop-up shop")
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  expect(await countSets()).toBe(2)
})

for (const isOnlyOne of [false, true]) {
  const which = isOnlyOne ? "the only one left" : "one that was chosen"
  test(`after a lost answer, "Create" opens the settings of ${which}`, async ({
    page,
    sql,
    countSets,
    makeChannel,
    makeLive,
    makeOwn,
  }) => {
    await makeChannel("Pop-up shop")
    await makeLive({ site_name: "Baltic" })
    if (isOnlyOne) {
      const [{ id: first }] = await sql(
        "select id from sales_channel where name = $1",
        [FIRST_CHANNEL]
      )
      await makeOwn(first, { site_name: "Our own" })
    }
    const count = await countSets()
    await openAdmin(page, PATH)
    await addButton(page).click()
    if (!isOnlyOne) {
      await chooseChannel(page, "Pop-up shop")
    }
    await expect(channelField(page)).toHaveText("Pop-up shop")
    await loseNextAnswer(page)
    await createButton(page).click()

    await expect(failure(page)).toContainText("Check your connection")
    // Not the other one, which nobody asked for.
    await expect(channelField(page)).toHaveText("Pop-up shop (has its own)")
    await createButton(page).click()
    await expect(
      toast(page, "Pop-up shop has its own settings already. They are open now.")
    ).toBeVisible()
    await expect(page).toHaveURL(OWN_SET)
    await expect(field(page, "Site name")).toHaveValue("Baltic")
    expect(await countSets()).toBe(count + 1)
  })
}

test("a form that is there stays while the sales channels load again", async ({
  page,
  context,
  makeChannel,
  makeLive,
}) => {
  await makeChannel("Pop-up shop")
  await makeLive({ site_name: "Baltic" })
  const held: Route[] = []
  await page.route(CHANNELS, (route) => {
    held.push(route)
  })
  const running = new Set<Request>()
  let lastChange = Date.now()
  const note = (change: (request: Request) => unknown) => (request: Request) => {
    change(request)
    lastChange = Date.now()
  }
  page.on("request", note((request) => running.add(request)))
  page.on("requestfinished", note((request) => running.delete(request)))
  page.on("requestfailed", note((request) => running.delete(request)))
  await openAdmin(page, PATH)
  // All but the sales channels is loaded when the connection is lost.
  await expect
    .poll(
      () =>
        held.length === 1 && running.size === 1 && Date.now() - lastChange > 1000,
      { timeout: 20_000 }
    )
    .toBe(true)
  await expect(field(page, "Site name")).toHaveCount(0)
  await context.setOffline(true)
  await held[0]!.abort()
  // It is tried once more. A request that is held here gets no error of its own.
  await expect.poll(() => held.length).toBe(2)
  await held[1]!.abort()

  await field(page, "Site name").fill("Typed")
  await context.setOffline(false)
  await expect.poll(() => held.length).toBe(3)
  await expect(progress(page)).toHaveText("Saved")
  await expect(field(page, "Site name")).toHaveValue("Typed")
  await held[2]!.continue()
  await expect(usage(page)).toHaveText(
    `Used by ${FIRST_CHANNEL} and Pop-up shop.`
  )
  await expect(field(page, "Site name")).toHaveValue("Typed")
})

test("a delete does not call the default settings unpublished when nobody knows", async ({
  page,
  makeChannel,
  makeLive,
  makeOwnLive,
}) => {
  await makeLive({ site_name: "Baltic" })
  const id = await makeOwnLive(await makeChannel("Pop-up shop"), {
    site_name: "Pop-up",
  })
  await page.route(/\/admin\/content\/entries\?(.*&)?type=settings/, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, setPath(id))
  await expect(usage(page)).toContainText(
    "Which sales channels have their own could not be loaded."
  )
  await (await openMenu(page)).click()
  await expect(prompt(page)).toContainText(
    "The default settings take over at once in Pop-up shop."
  )
})

test("other settings open after the changes are saved", async ({
  page,
  context,
  get,
  makeChannel,
  makeLive,
  makeOwn,
}) => {
  const defaultId = await makeLive({ site_name: "Baltic" })
  await makeOwn(await makeChannel("Pop-up shop"), { site_name: "Pop-up" })
  const storedName = async () =>
    (await get(`${ENTRIES}/${defaultId}`)).entry.draft.fields.site_name
  await openAdmin(page, PATH)

  // Long before the pause that starts a save.
  await field(page, "Site name").fill("Baltic Linen")
  await chooseSet(page, "Pop-up shop")
  await expect(field(page, "Site name")).toHaveValue("Pop-up")
  await expect(prompt(page)).toHaveCount(0)
  expect(await storedName()).toBe("Baltic Linen")

  await chooseSet(page, "Default settings")
  await expect(field(page, "Site name")).toHaveValue("Baltic Linen")
  await context.setOffline(true)
  await field(page, "Site name").fill("Lost")
  await chooseSet(page, "Pop-up shop")
  await expect(prompt(page)).toContainText("Leave without saving?")
  await prompt(page).getByRole("button", { name: "Keep editing" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(choice(page)).toHaveText("Default settings")
  await expect(field(page, "Site name")).toHaveValue("Lost")

  await chooseSet(page, "Pop-up shop")
  await expect(prompt(page)).toBeVisible()
  await context.setOffline(false)
  // While it asks, it saves too, and then there is nothing to ask.
  await expect(field(page, "Site name")).toHaveValue("Pop-up")
  expect(await storedName()).toBe("Lost")
})

test("deleting a channel’s settings gives it the default at once", async ({
  page,
  sql,
  countSets,
  makeLive,
  makeOwnLive,
  makeChannel,
  visit,
}) => {
  await makeChannel("Pop-up shop")
  await makeLive({ site_name: "Baltic" })
  const [{ id: first }] = await sql(
    "select id from sales_channel where name = $1",
    [FIRST_CHANNEL]
  )
  const own = await makeOwnLive(first, { site_name: "Our own" })
  expect((await visit()).fields.site_name).toBe("Our own")
  await openAdmin(page, PATH)

  const disabled = await openMenu(page)
  await expect(disabled).toHaveAttribute("aria-disabled", "true")
  await expect(disabled).toContainText("The default settings can’t be deleted")
  await page.keyboard.press("Escape")

  await chooseSet(page, FIRST_CHANNEL)
  await expect(page).toHaveURL(`/app${setPath(own)}`)
  await (await openMenu(page)).click()
  await expect(prompt(page)).toHaveAccessibleName(
    `Delete the settings for ${FIRST_CHANNEL}?`
  )
  await expect(prompt(page)).toContainText(
    `The default settings take over at once in ${FIRST_CHANNEL}.`
  )
  await expect(prompt(page)).toContainText(
    "They are deleted for good, with their translations and earlier versions."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  await expect(setMenu(page)).toBeFocused()
  expect(await countSets()).toBe(2)

  // What was typed last goes with them, without another question.
  await field(page, "Site name").fill("Never saved")
  await (await openMenu(page)).click()
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(
    toast(page, `The settings for ${FIRST_CHANNEL} were deleted`)
  ).toBeVisible()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(prompt(page)).toHaveCount(0)
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await expect(choice(page)).toHaveText("Default settings")
  await expect(choice(page)).toBeFocused()
  await expect(usage(page)).toHaveText(
    `Used by ${FIRST_CHANNEL} and Pop-up shop.`
  )
  expect(await countSets()).toBe(1)
  expect((await visit()).fields.site_name).toBe("Baltic")
})

test("a delete that fails says so, and one that is done already does not", async ({
  page,
  request,
  countSets,
  makeChannel,
  makeOwn,
}) => {
  const id = await makeOwn(await makeChannel("Pop-up shop"), {
    site_name: "Pop-up",
  })
  await openAdmin(page, setPath(id))
  await (await openMenu(page)).click()
  await expect(prompt(page)).toContainText(
    "They were never published, so nothing changes on the storefront."
  )
  let isBroken = true
  await page.route(`**${ENTRIES}/${id}`, (route) =>
    route.request().method() === "DELETE" && isBroken
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback()
  )
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(prompt(page).getByRole("alert")).toContainText(
    "Check your connection and try again."
  )
  await prompt(page).getByRole("button", { name: "Cancel" }).click()
  // The form goes on saving.
  await field(page, "Site name").fill("Pop-up shop")
  await expect(progress(page)).toHaveText("Saved")
  expect(await countSets()).toBe(1)

  isBroken = false
  await (await openMenu(page)).click()
  await answerOf(
    request.delete(`${ENTRIES}/${id}`, { headers: await signIn(request) })
  )
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(
    toast(page, "The settings for Pop-up shop were deleted")
  ).toBeVisible()
})

test("settings go with their sales channel", async ({
  page,
  request,
  sql,
  countSets,
  makeChannel,
  makeLive,
  makeOwn,
}) => {
  const popUp = await makeChannel("Pop-up shop")
  const wholesale = await makeChannel("Wholesale")
  await makeLive({ site_name: "Baltic" })
  const id = await makeOwn(popUp, { site_name: "Pop-up" })
  const remove = async (channelId: string) =>
    await answerOf(
      request.delete(`/admin/sales-channels/${channelId}`, {
        headers: await signIn(request),
      })
    )
  await openAdmin(page, setPath(id))
  await expect(field(page, "Site name")).toHaveValue("Pop-up")
  await remove(popUp)
  await expect.poll(countSets, { timeout: 15_000 }).toBe(1)

  await field(page, "Site name").fill("Too late")
  await expect(alert(page)).toContainText(
    "These settings were deleted in the meantime, on their own or with their sales channel. Copy the texts that you want to keep."
  )
  await chooseSet(page, "Default settings")
  await prompt(page)
    .getByRole("button", { name: "Leave without saving" })
    .click()
  await expect(field(page, "Site name")).toHaveValue("Baltic")

  // An old link to them.
  await page.goto(`/app${setPath(id)}`)
  await expect(page.getByRole("alert")).toContainText(
    "These settings don’t exist"
  )
  await page.getByRole("button", { name: "Open the default settings" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(field(page, "Site name")).toHaveValue("Baltic")

  // One that is deleted while someone is about to choose it.
  await addButton(page).click()
  await chooseChannel(page, "Wholesale")
  await remove(wholesale)
  await createButton(page).click()
  await expect(failure(page)).toContainText(
    "This sales channel was deleted in the meantime."
  )
  await expect(channelField(page)).toHaveText(FIRST_CHANNEL)
  await page.keyboard.press("Escape")
  // Now there is one sales channel, and so no choice.
  await expect(choice(page)).toHaveCount(0)
  expect(await countSets()).toBe(1)

  // One that an error has left over can still be found and deleted.
  const lost = await makeChannel("Lost")
  const leftOver = await makeOwn(lost, { site_name: "Left over" })
  await sql("update sales_channel set deleted_at = now() where id = $1", [lost])
  await page.goto(`/app${PATH}`)
  await chooseSet(page, "Deleted sales channel")
  await expect(page).toHaveURL(`/app${setPath(leftOver)}`)
  await expect(usage(page)).toHaveText(
    "This sales channel was deleted, so nothing uses these settings."
  )
  await (await openMenu(page)).click()
  await expect(prompt(page)).toContainText("Their sales channel was deleted")
  await prompt(page).getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(choice(page)).toHaveCount(0)
})

test("a role that may not see sales channels still edits what there is", async ({
  page,
  makeChannel,
  makeLive,
  makeOwn,
  get,
}) => {
  await makeLive({ site_name: "Baltic" })
  const ids = [
    await makeOwn(await makeChannel("Pop-up shop"), { site_name: "Pop-up" }),
    await makeOwn(await makeChannel("Wholesale"), { site_name: "Trade" }),
  ].sort()
  await forbidChannels(page)
  await openAdmin(page, PATH)

  await expect(usage(page)).toHaveText(
    "Used by every sales channel that doesn’t have its own. Your role in Medusa may not see sales channels, so their names aren’t shown."
  )
  await expect(button(page, "Try again")).toHaveCount(0)
  await expect(addButton(page)).toHaveAttribute("aria-disabled", "true")
  await expect(addButton(page)).toHaveAccessibleDescription(
    "Your role in Medusa may not see sales channels, so you can’t choose one."
  )

  await chooseSet(page, "Unknown sales channel 2")
  await expect(page).toHaveURL(`/app${setPath(ids[1])}`)
  await expect(usage(page)).toContainText(
    "Not published yet. Until then, this sales channel uses the default settings."
  )
  await field(page, "Site name").fill("Known")
  await expect(progress(page)).toHaveText("Saved")
  await button(page, "Publish").click()
  await expect(summary(page)).toHaveAccessibleName(
    "Publish the settings for this sales channel"
  )
  await publishSummary(page)
  await expectLive(page, "The settings for this sales channel are live")
  expect(
    (await get(`${ENTRIES}/${ids[1]}`)).entry
  ).toMatchObject({ status: "published" })
})

test("sales channels that fail to load can be loaded again", async ({
  page,
  makeChannel,
  makeLive,
}) => {
  await makeChannel("Pop-up shop")
  await makeLive({ site_name: "Baltic" })
  await page.route(CHANNELS, (route) =>
    route.fulfill({ status: 500, json: {} })
  )
  await openAdmin(page, PATH)

  // The form is there all the same.
  await expect(field(page, "Site name")).toHaveValue("Baltic")
  await expect(usage(page)).toContainText(
    "Which sales channels have their own could not be loaded."
  )
  await expect(addButton(page)).toHaveAccessibleDescription(
    "The sales channels could not be loaded."
  )
  await page.unroute(CHANNELS)
  await button(page, "Try again").click()
  await expect(usage(page)).toHaveText(
    `Used by ${FIRST_CHANNEL} and Pop-up shop.`
  )
  await expect(choice(page)).toBeFocused()
  await expect(button(page, "Try again")).toHaveCount(0)
  await expect(addButton(page)).not.toHaveAttribute("aria-disabled", "true")
})

test("many sales channels are counted, and not all named", async ({
  page,
  makeChannel,
  makeLive,
}) => {
  for (const name of ["Alpha", "Beta", "Gamma", "Omega", "Sigma"]) {
    await makeChannel(name)
  }
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await expect(usage(page)).toHaveText(
    `Used by Alpha, Beta, ${FIRST_CHANNEL} and 3 more.`
  )
})

test("all of it works with the keyboard", async ({
  page,
  makeChannel,
  makeLive,
}) => {
  await makeChannel("Pop-up shop")
  await makeLive({ site_name: "Baltic" })
  await openAdmin(page, PATH)
  await choice(page).focus()
  await page.keyboard.press("Tab")
  await expect(addButton(page)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(setMenu(page)).toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Enter")
  await expect(addDrawer(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(addDrawer(page)).toBeHidden()
  await expect(addButton(page)).toBeFocused()

  await page.keyboard.press("Enter")
  await channelField(page).focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("option", { name: FIRST_CHANNEL })
  ).toBeFocused()
  await page.keyboard.type("Pop")
  await expect(page.getByRole("option", { name: "Pop-up shop" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(channelField(page)).toHaveText("Pop-up shop")
  await page.keyboard.press("Tab")
  await expect(start(page, "A copy of the default settings")).toBeFocused()
  // The choice follows only while the key is down, as a finger holds it.
  await page.keyboard.press("ArrowDown", { delay: 100 })
  await expect(start(page, "Empty settings")).toBeChecked()
  await createButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(OWN_SET)
  await expect(choice(page)).toBeFocused()

  await setMenu(page).focus()
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await expect(prompt(page)).toBeVisible()
  await prompt(page).getByRole("button", { name: "Delete" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(`/app${PATH}`)
  await expect(choice(page)).toBeFocused()
})

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: PHONE })

  test("the choice fits, and a finger can hit all of it", async ({
    page,
    makeChannel,
    makeLive,
    makeOwnLive,
  }) => {
    const long = `Pop-up shop ${"x".repeat(60)}`
    const id = await makeOwnLive(await makeChannel(long), { site_name: "Pop" })
    await makeChannel("Wholesale")
    await makeLive({ site_name: "Baltic" })
    await openAdmin(page, PATH)
    await expect(usage(page)).toContainText("has its own.")
    expect(await tooWide(page, ".sfs-settings")).toEqual([])
    for (const target of [choice(page), addButton(page), setMenu(page)]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }

    await addButton(page).tap()
    await expect(addDrawer(page)).toBeVisible()
    // The drawer slides in from the side.
    await expect
      .poll(() => tooWide(page, "[role=dialog]"))
      .toEqual([])
    for (const target of [
      channelField(page),
      addDrawer(page).getByRole("button", { name: "Cancel" }),
      createButton(page),
    ]) {
      expect(await tapHeight(target)).toBeGreaterThanOrEqual(44)
    }
    await addDrawer(page).getByRole("button", { name: "Cancel" }).tap()

    await choice(page).tap()
    await page.getByRole("option", { name: long }).tap()
    await expect(page).toHaveURL(`/app${setPath(id)}`)
    await expect(usage(page)).toContainText("Used only by Pop-up shop")
    expect(await tooWide(page, ".sfs-settings")).toEqual([])
    await setMenu(page).tap()
    await page.getByRole("menuitem", { name: "Delete these settings" }).tap()
    await expect(prompt(page)).toBeVisible()
    expect(await tooWide(page, "[role=alertdialog]")).toEqual([])
    await prompt(page).getByRole("button", { name: "Delete" }).tap()
    await expect(page).toHaveURL(`/app${PATH}`)
    await expect(form(page).getByText("Published", { exact: true })).toBeVisible()
  })
})
