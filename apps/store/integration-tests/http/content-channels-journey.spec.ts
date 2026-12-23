import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  deleteSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const PLACEMENTS = "/admin/content/placements"
const STORE = "/store/content"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Config = { headers: Record<string, string> }
    let admin: Config
    /** The ids of two sales channels, and a storefront for each. */
    let webshop: string
    let outlet: string
    let webshopFront: Config
    let outletFront: Config
    /** One storefront for both channels. */
    let sharedFront: Config

    /** What an admin route answers to a request that has to succeed. */
    const post = async (path: string, body: object = {}) =>
      (await api.post(path, body, admin)).data
    /** The error of a request that has to be refused. */
    const refused = async (request: Promise<unknown>) =>
      await request.then(
        () => {
          throw new Error("The request was not refused.")
        },
        ({ response }) => ({ status: response.status, ...response.data })
      )

    const createPage = async (
      title: string,
      slug: string,
      sales_channel_ids: string[] | null
    ) => {
      const { entry } = await post(ENTRIES, {
        type: "page",
        title,
        slug,
        sales_channel_ids,
        blocks: [{ type: "hero", fields: { heading: title } }],
      })
      return entry
    }
    const publish = async ({
      id,
      draft,
    }: {
      id: string
      draft: { revision: number }
    }) =>
      (
        await post(`${ENTRIES}/${id}/publish`, {
          revision: draft.revision,
        })
      ).entry
    const place = async (entry_id: string, sales_channel_id: string | null) =>
      (await post(PLACEMENTS, { role: "homepage", sales_channel_id, entry_id }))
        .placement

    /** What a visitor sees: the page's title, or the error's code or status. */
    const visit = async (from: Config, path: string) =>
      await api.get(`${STORE}${path}`, from).then(
        ({ data }) => {
          expect(data.entry.blocks).toHaveLength(1)
          return data.entry.title
        },
        ({ response }) => response.data.code ?? response.status
      )
    /** The titles in the list, with a star at the homepage. */
    const sitemap = async (from: Config, query = "") => {
      const { data } = await api.get(`${STORE}/entries/page${query}`, from)
      return data.entries
        .map(
          ({ title, is_homepage }: { title: string; is_homepage: boolean }) =>
            is_homepage ? `${title}*` : title
        )
        .sort()
    }

    beforeEach(async () => {
      const container = getContainer()
      const login = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: login.email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({
        input: { salesChannelsData: [{ name: "Webshop" }, { name: "Outlet" }] },
      })
      ;[webshop, outlet] = ["Webshop", "Outlet"].map(
        (name) => channels.find((channel) => channel.name === name)!.id
      )
      const createStorefront = async (channelIds: string[]) => {
        const { result: keys } = await createApiKeysWorkflow(container).run({
          input: {
            api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
          },
        })
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: keys[0].id, add: channelIds },
        })
        return { headers: { "x-publishable-api-key": keys[0].token } }
      }
      webshopFront = await createStorefront([webshop])
      outletFront = await createStorefront([outlet])
      sharedFront = await createStorefront([webshop, outlet])
    })

    it("gives two storefronts their own pages and homepages", async () => {
      const inWebshop = `?sales_channel_id=${webshop}`
      const inOutlet = `?sales_channel_id=${outlet}`

      // A homepage for every channel. A draft cannot be one.
      const start = await createPage("Start", "start", null)
      const early = await refused(
        api.post(
          PLACEMENTS,
          { role: "homepage", sales_channel_id: null, entry_id: start.id },
          admin
        )
      )
      expect(early).toMatchObject({ status: 400, type: "not_allowed" })
      await publish(start)
      expect(await visit(webshopFront, "/home")).toBe(404)
      await place(start.id, null)
      for (const front of [webshopFront, outletFront, sharedFront]) {
        expect(await visit(front, "/home")).toBe("Start")
      }

      // Each storefront has a page of its own at one address.
      await publish(await createPage("About the webshop", "about", [webshop]))
      const about = await publish(
        await createPage("About the outlet", "about", [outlet])
      )
      const path = "/entries/page/about"
      expect(await visit(webshopFront, path)).toBe("About the webshop")
      expect(await visit(outletFront, path)).toBe("About the outlet")
      expect(await visit(sharedFront, path)).toBe("sales_channel_required")
      expect(await visit(sharedFront, `${path}${inOutlet}`)).toBe(
        "About the outlet"
      )
      expect(await sitemap(sharedFront)).toEqual([
        "About the outlet",
        "About the webshop",
        "Start*",
      ])

      // A third page cannot have that address in both channels.
      const clash = await createPage("About all", "about", null)
      const { errors } = await refused(
        api.post(`${ENTRIES}/${clash.id}/publish`, { revision: 1 }, admin)
      )
      expect(errors).toMatchObject([{ path: "slug", code: "slug_in_use" }])

      // The outlet gets a homepage of its own, and nobody else sees a change.
      const sale = await publish(await createPage("Sale", "sale", [outlet]))
      const own = await place(sale.id, outlet)
      expect(await visit(outletFront, "/home")).toBe("Sale")
      expect(await visit(webshopFront, "/home")).toBe("Start")
      expect(await visit(sharedFront, "/home")).toBe("Start")
      expect(await visit(sharedFront, `/home${inOutlet}`)).toBe("Sale")
      expect(await sitemap(outletFront)).toEqual([
        "About the outlet",
        "Sale*",
        "Start",
      ])
      expect(await sitemap(sharedFront, inWebshop)).toEqual([
        "About the webshop",
        "Start*",
      ])

      // It cannot go offline or leave the outlet while it is used there.
      expect(
        await refused(api.post(`${ENTRIES}/${sale.id}/unpublish`, {}, admin))
      ).toMatchObject({
        status: 400,
        code: "entry_in_use",
        placements: [{ id: own.id, sales_channel_id: outlet }],
      })
      const { entry: moved } = await post(`${ENTRIES}/${sale.id}`, {
        revision: sale.draft.revision,
        title: "Sale",
        slug: "sale",
        sales_channel_ids: [webshop],
        blocks: sale.draft.blocks,
      })
      expect(
        await refused(
          api.post(
            `${ENTRIES}/${sale.id}/publish`,
            { revision: moved.draft.revision },
            admin
          )
        )
      ).toMatchObject({
        code: "invalid_content",
        errors: [{ path: "sales_channel_ids", code: "entry_in_use" }],
      })
      expect(await visit(outletFront, "/home")).toBe("Sale")

      // Without it, the default takes over, and the page can move.
      await api.delete(`${PLACEMENTS}/${own.id}`, admin)
      expect(await visit(outletFront, "/home")).toBe("Start")
      await publish(moved)
      expect(await visit(outletFront, "/entries/page/sale")).toBe(404)
      expect(await visit(webshopFront, "/entries/page/sale")).toBe("Sale")

      // A new default, and the old one can be deleted.
      const next = await publish(await createPage("Welcome", "welcome", null))
      await place(next.id, null)
      await api.delete(`${ENTRIES}/${start.id}`, admin)
      for (const front of [webshopFront, outletFront, sharedFront]) {
        expect(await visit(front, "/home")).toBe("Welcome")
        expect(await visit(front, "/entries/page/start")).toBe(404)
      }

      // The outlet closes. Its page stays in the admin, and names the channel.
      await deleteSalesChannelsWorkflow(getContainer()).run({
        input: { ids: [outlet] },
      })
      expect(await visit(webshopFront, "/home")).toBe("Welcome")
      expect(await sitemap(webshopFront)).toEqual([
        "About the webshop",
        "Sale",
        "Welcome*",
      ])
      const { entry } = (await api.get(`${ENTRIES}/${about.id}`, admin)).data
      expect(entry).toMatchObject({
        status: "published",
        draft: { sales_channel_ids: [outlet] },
      })
      const gone = await refused(
        api.post(
          `${ENTRIES}/${about.id}/publish`,
          { revision: entry.draft.revision },
          admin
        )
      )
      expect(gone.errors).toMatchObject([
        { path: "sales_channel_ids", code: "unknown_channel" },
      ])
    })
  },
})
