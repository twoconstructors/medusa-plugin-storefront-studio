/// <reference types="jest" />
import { editorPath, settingsChannelOf } from "../../sections"
import { usersOfDefault } from "../settings-sets"

// It reads a constant that only the build of the admin puts in.
jest.mock("../sdk", () => ({ sdk: {}, postWithDetails: jest.fn() }))

const web = { id: "sc_web", name: "Web" }
const shop = { id: "sc_shop", name: "Shop" }
const popUp = { id: "sc_popup", name: "Pop-up" }

describe("usersOfDefault", () => {
  it("gives every channel the default when no other has settings", () => {
    const sets = [{ id: "e1", channelId: null, isLive: true }]
    expect(usersOfDefault(sets, [web, shop])).toEqual({
      users: [web, shop],
      own: [],
      waiting: [],
    })
  })

  it("counts a channel whose own settings are only a draft with the default", () => {
    const sets = [
      { id: "e1", channelId: null, isLive: true },
      { id: "e2", channelId: shop.id, isLive: true },
      { id: "e3", channelId: popUp.id, isLive: false },
    ]
    expect(usersOfDefault(sets, [web, shop, popUp])).toEqual({
      users: [web, popUp],
      own: [shop],
      waiting: [popUp],
    })
  })

  it("leaves out the settings of a channel that is gone", () => {
    const sets = [{ id: "e2", channelId: "sc_gone", isLive: true }]
    expect(usersOfDefault(sets, [web])).toEqual({
      users: [web],
      own: [],
      waiting: [],
    })
  })
})

describe("the address of site settings", () => {
  const settings = (placements: { sales_channel_id: string | null }[]) => ({
    type: "settings",
    id: "e1",
    placements,
  })

  it("is the section for the default ones", () => {
    const entry = settings([{ sales_channel_id: null }])
    expect(settingsChannelOf(entry)).toBeNull()
    expect(editorPath(entry)).toBe("/storefront/settings")
  })

  it("has the id for those of a sales channel", () => {
    const entry = settings([{ sales_channel_id: shop.id }])
    expect(settingsChannelOf(entry)).toBe(shop.id)
    expect(editorPath(entry)).toBe("/storefront/settings/e1")
  })

  it("does not change for a page that is a channel's homepage", () => {
    expect(
      editorPath({
        type: "page",
        id: "e1",
        placements: [{ sales_channel_id: shop.id }],
      })
    ).toBe("/storefront/pages/e1")
  })
})
