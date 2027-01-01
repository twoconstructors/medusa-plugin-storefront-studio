import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const ADMIN = "/admin/content/entries"
const STORE = "/store/content/entries"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config

    /** What an admin route answers to a request that has to succeed. */
    const post = async (path: string, body: object = {}) =>
      (await api.post(`${ADMIN}${path}`, body, admin)).data

    /** What a visitor gets at an address: the entry, or the error's status. */
    const visit = async (slug: string) =>
      await api.get(`${STORE}/page/${slug}`, storefront).then(
        ({ data }) => data.entry,
        ({ response }) => response.status
      )
    const liveSlugs = async () => {
      const { data } = await api.get(`${STORE}/page`, storefront)
      return data.entries.map(({ slug }: { slug: string }) => slug)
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

      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Webshop", type: "publishable", created_by: "" }],
        },
      })
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }
    })

    it("takes a page from its first draft to its deletion", async () => {
      const document = {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Since 1990" }],
          },
        ],
      }

      // Created empty, and then saved with blocks: nobody sees it yet.
      const { entry: created } = await post("", { type: "page" })
      const { id } = created
      const { entry: saved } = await post(`/${id}`, {
        revision: created.draft.revision,
        title: "About us",
        slug: "about-us",
        fields: { seo_title: "About" },
        blocks: [
          {
            type: "hero",
            fields: {
              heading: "Hello",
              button_label: "Contact",
              button_link: "/contact",
            },
          },
          { type: "rich_text", fields: { content: JSON.stringify(document) } },
        ],
      })
      expect(await visit("about-us")).toBe(404)
      expect(await liveSlugs()).toEqual([])

      // Published.
      const { entry: published } = await post(`/${id}/publish`, {
        revision: saved.draft.revision,
      })
      const [hero, text] = saved.draft.blocks
      const first = await visit("about-us")
      expect(first).toEqual({
        id,
        type: "page",
        product_id: null,
        collection_id: null,
        category_id: null,
        locale: null,
        title: "About us",
        slug: "about-us",
        alternates: [{ locale: "en-US", slug: "about-us" }],
        published_at: published.published_at,
        is_homepage: false,
        fields: {
          seo_title: "About",
          seo_description: "",
          seo_image: null,
          hide_from_search: false,
        },
        blocks: [
          {
            id: hero.id,
            type: "hero",
            fields: {
              heading: "Hello",
              text: "",
              image: null,
              button_label: "Contact",
              button_link: { url: "/contact" },
            },
          },
          { id: text.id, type: "rich_text", fields: { content: document } },
        ],
      })

      // Changed: the blocks swap places and the address moves, in the draft.
      const { entry: changed } = await post(`/${id}`, {
        revision: saved.draft.revision,
        title: "Our story",
        slug: "our-story",
        fields: saved.draft.fields,
        blocks: [text, { ...hero, fields: { heading: "Welcome" } }],
      })
      expect(changed.status).toBe("changed")
      expect(await visit("about-us")).toEqual(first)
      expect(await visit("our-story")).toBe(404)

      await post(`/${id}/publish`, { revision: changed.draft.revision })
      expect(await visit("about-us")).toBe(404)
      expect(await visit("our-story")).toMatchObject({
        id,
        title: "Our story",
        blocks: [
          { id: text.id },
          { id: hero.id, fields: { heading: "Welcome", button_link: null } },
        ],
      })

      // The first version comes back as a draft, and then to visitors.
      const { entry: restored } = await post(`/${id}/versions/1/restore`, {
        revision: changed.draft.revision,
      })
      expect(await visit("about-us")).toBe(404)
      await post(`/${id}/publish`, { revision: restored.draft.revision })
      expect(await visit("about-us")).toEqual({
        ...first,
        published_at: expect.any(String),
      })

      // A copy has an address and blocks of its own.
      const { entry: copy } = await post(`/${id}/duplicate`)
      expect(await liveSlugs()).toEqual(["about-us"])
      await post(`/${copy.id}/publish`, { revision: copy.draft.revision })
      expect(await liveSlugs()).toEqual([copy.draft.slug, "about-us"])
      const copied = await visit(copy.draft.slug)
      expect(copied.blocks.map(({ fields }) => fields)).toEqual(
        first.blocks.map(({ fields }) => fields)
      )
      expect(copied.blocks[0].id).not.toBe(hero.id)

      // Offline, and online again from the draft that was kept.
      await post(`/${id}/unpublish`)
      expect(await visit("about-us")).toBe(404)
      expect(await liveSlugs()).toEqual([copy.draft.slug])
      await post(`/${id}/publish`, { revision: restored.draft.revision })
      expect(await visit("about-us")).toMatchObject({ id, title: "About us" })

      // Deleted for good; the copy stays.
      await api.delete(`${ADMIN}/${id}`, admin)
      expect(await visit("about-us")).toBe(404)
      expect(await liveSlugs()).toEqual([copy.draft.slug])
      expect(await visit(copy.draft.slug)).toEqual(copied)
    })
  },
})
