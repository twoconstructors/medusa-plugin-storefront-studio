import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/definitions"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let admin: { headers: Record<string, string> }

    beforeEach(async () => {
      const login = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: login })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: login.email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", login)
      admin = { headers: { authorization: `Bearer ${data.token}` } }
    })

    it("describes the form of every content type and block", async () => {
      const { status, data } = await api.get(URL, admin)

      expect(status).toBe(200)
      // The whole answer, so that a model or a new key does not slip in.
      expect(data).toEqual({
        content_types: [
          {
            type: "page",
            label: "Page",
            description: null,
            fields: [
              {
                name: "seo_title",
                kind: "text",
                label: "SEO title",
                required: false,
                translatable: true,
              },
              {
                name: "seo_description",
                kind: "textarea",
                label: "SEO description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_image",
                kind: "image",
                label: "SEO image",
                required: false,
                translatable: true,
              },
              {
                name: "hide_from_search",
                kind: "boolean",
                label: "Hide from search engines",
                required: false,
                translatable: false,
              },
            ],
            together: [],
          },
        ],
        block_types: [
          {
            type: "hero",
            label: "Hero",
            description:
              "A large heading for the top of a page, with a text, an image and a button.",
            fields: [
              {
                name: "heading",
                kind: "text",
                label: "Heading",
                required: true,
                translatable: true,
              },
              {
                name: "text",
                kind: "textarea",
                label: "Text",
                required: false,
                translatable: true,
              },
              {
                name: "image",
                kind: "image",
                label: "Image",
                required: false,
                translatable: true,
              },
              {
                name: "button_label",
                kind: "text",
                label: "Button label",
                required: false,
                translatable: true,
              },
              {
                name: "button_link",
                kind: "link",
                label: "Button link",
                required: false,
                translatable: true,
              },
            ],
            together: [["button_label", "button_link"]],
          },
          {
            type: "rich_text",
            label: "Rich text",
            description: "Formatted text with headings, lists and links.",
            fields: [
              {
                name: "content",
                kind: "rich_text",
                label: "Content",
                required: true,
                translatable: true,
              },
            ],
            together: [],
          },
        ],
      })
    })

    it("refuses anyone without an admin login", async () => {
      const { status, data } = await api
        .get(URL)
        .catch(({ response }) => response)

      expect(status).toBe(401)
      expect(data).not.toHaveProperty("content_types")
    })
  },
})
