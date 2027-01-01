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
                label: "Title",
                required: false,
                translatable: true,
              },
              {
                name: "seo_description",
                kind: "textarea",
                label: "Description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_image",
                kind: "image",
                label: "Sharing image",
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
            is_addressed: true,
            is_named: false,
            has_blocks: true,
            plural: null,
            path: null,
          },
          {
            type: "product",
            label: "Product description",
            description: null,
            fields: [
              {
                name: "description",
                kind: "rich_text",
                label: "Description",
                required: true,
                translatable: true,
              },
            ],
            together: [],
            is_addressed: false,
            is_named: false,
            has_blocks: true,
            plural: null,
            path: null,
          },
          // The same fields as of a product, but all of them can be empty.
          ...[
            ["collection", "Collection content"],
            ["category", "Category content"],
          ].map(([type, label]) => ({
            type,
            label,
            description: null,
            fields: [
              {
                name: "description",
                kind: "rich_text",
                label: "Description",
                required: false,
                translatable: true,
              },
            ],
            together: [],
            is_addressed: false,
            is_named: false,
            has_blocks: true,
            plural: null,
            path: null,
          })),
          {
            type: "settings",
            label: "Site settings",
            description: null,
            fields: [
              {
                name: "site_name",
                kind: "text",
                label: "Site name",
                required: true,
                translatable: true,
              },
              {
                name: "logo",
                kind: "image",
                label: "Logo",
                required: false,
                translatable: true,
              },
              {
                name: "footer_text",
                kind: "textarea",
                label: "Footer text",
                required: false,
                translatable: true,
              },
              {
                name: "email",
                kind: "text",
                label: "Email",
                required: false,
                translatable: true,
              },
              {
                name: "phone",
                kind: "text",
                label: "Phone",
                required: false,
                translatable: true,
              },
              {
                name: "announcement",
                kind: "text",
                label: "Announcement",
                required: false,
                translatable: true,
              },
              {
                name: "social_links",
                kind: "list",
                label: "Social links",
                required: false,
                translatable: false,
                item_label: "Social link",
                fields: [
                  {
                    name: "network",
                    kind: "select",
                    label: "Network",
                    required: true,
                    translatable: false,
                    options: [
                      { value: "instagram", label: "Instagram" },
                      { value: "facebook", label: "Facebook" },
                      { value: "tiktok", label: "TikTok" },
                      { value: "youtube", label: "YouTube" },
                      { value: "x", label: "X" },
                      { value: "linkedin", label: "LinkedIn" },
                      { value: "pinterest", label: "Pinterest" },
                      { value: "other", label: "Other" },
                    ],
                  },
                  {
                    name: "link",
                    kind: "link",
                    label: "Link",
                    required: true,
                    translatable: true,
                  },
                ],
              },
              {
                name: "seo_title",
                kind: "text",
                label: "Title",
                required: false,
                translatable: true,
              },
              {
                name: "seo_description",
                kind: "textarea",
                label: "Description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_image",
                kind: "image",
                label: "Sharing image",
                required: false,
                translatable: true,
              },
            ],
            together: [],
            is_addressed: false,
            is_named: false,
            has_blocks: false,
            plural: null,
            path: null,
          },
          {
            type: "menu",
            label: "Menu",
            description: null,
            fields: [
              {
                name: "items",
                kind: "list",
                label: "Items",
                required: false,
                translatable: false,
                item_label: "Item",
                depth_field: "depth",
                fields: [
                  {
                    name: "label",
                    kind: "text",
                    label: "Label",
                    required: true,
                    translatable: true,
                    name_of: "link",
                  },
                  {
                    name: "link",
                    kind: "link",
                    label: "Link",
                    required: false,
                    translatable: true,
                  },
                  {
                    name: "depth",
                    kind: "number",
                    label: "Depth",
                    required: true,
                    translatable: false,
                    min: 0,
                    max: 2,
                    default: 0,
                  },
                ],
              },
            ],
            together: [],
            is_addressed: false,
            is_named: true,
            has_blocks: false,
            plural: null,
            path: null,
          },
          {
            type: "post",
            label: "Post",
            description: null,
            fields: [
              {
                name: "excerpt",
                kind: "textarea",
                label: "Excerpt",
                required: false,
                translatable: true,
              },
              {
                name: "cover",
                kind: "image",
                label: "Cover image",
                required: false,
                translatable: true,
              },
              {
                name: "author",
                kind: "text",
                label: "Author",
                required: false,
                translatable: true,
              },
              {
                name: "date",
                kind: "date",
                label: "Date",
                required: false,
                translatable: false,
                publish_day: true,
              },
              {
                name: "categories",
                kind: "entries",
                label: "Categories",
                required: false,
                translatable: false,
                entry_type: "post_category",
              },
              {
                name: "seo_title",
                kind: "text",
                label: "Title",
                required: false,
                translatable: true,
              },
              {
                name: "seo_description",
                kind: "textarea",
                label: "Description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_image",
                kind: "image",
                label: "Sharing image",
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
            is_addressed: true,
            is_named: false,
            has_blocks: true,
            plural: null,
            path: "/blog/:slug",
          },
          {
            type: "post_category",
            label: "Post category",
            description: null,
            fields: [
              {
                name: "description",
                kind: "textarea",
                label: "Description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_title",
                kind: "text",
                label: "Title",
                required: false,
                translatable: true,
              },
              {
                name: "seo_description",
                kind: "textarea",
                label: "Description",
                required: false,
                translatable: true,
              },
              {
                name: "seo_image",
                kind: "image",
                label: "Sharing image",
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
            is_addressed: true,
            is_named: false,
            has_blocks: false,
            plural: null,
            path: "/blog/categories/:slug",
          },
          // The store's own, in content-type-definitions.spec.ts.
          expect.objectContaining({ type: "shop_location" }),
        ],
        block_types: [
          {
            type: "hero",
            label: "Hero",
            description: "Large heading, text, image and a button",
            is_enabled: true,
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
            type: "product_grid",
            label: "Product grid",
            description: "Products you pick, or one collection",
            is_enabled: true,
            fields: [
              {
                name: "heading",
                kind: "text",
                label: "Heading",
                required: false,
                translatable: true,
              },
              {
                name: "source",
                kind: "select",
                label: "Products",
                required: true,
                translatable: false,
                options: [
                  {
                    value: "products",
                    label: "Chosen products",
                    description: "You pick them and set their order",
                  },
                  {
                    value: "collection",
                    label: "A collection",
                    description: "Always shows what’s in it now",
                  },
                ],
              },
              {
                name: "products",
                kind: "products",
                label: "Chosen products",
                required: true,
                translatable: false,
                only_when: { field: "source", value: "products" },
              },
              {
                name: "collection",
                kind: "collection",
                label: "Collection",
                required: true,
                translatable: false,
                only_when: { field: "source", value: "collection" },
              },
              {
                name: "limit",
                kind: "number",
                label: "Limit",
                description: "How many products to show at most",
                required: true,
                translatable: false,
                min: 1,
                max: 100,
                default: 8,
              },
            ],
            together: [],
          },
          {
            type: "image_with_text",
            label: "Image with text",
            description: "An image on the left or right of a text",
            is_enabled: true,
            fields: [
              {
                name: "image",
                kind: "image",
                label: "Image",
                required: true,
                translatable: true,
              },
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
                required: true,
                translatable: true,
              },
              {
                name: "image_side",
                kind: "select",
                label: "Image side",
                required: true,
                translatable: false,
                options: [
                  { value: "left", label: "Left" },
                  { value: "right", label: "Right" },
                ],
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
            description: "Headings, paragraphs, lists and links",
            is_enabled: true,
            fields: [
              {
                name: "content",
                kind: "rich_text",
                label: "Text",
                required: true,
                translatable: true,
              },
            ],
            together: [],
          },
          {
            type: "faq",
            label: "FAQ",
            description: "Questions that open to show the answer",
            is_enabled: true,
            fields: [
              {
                name: "heading",
                kind: "text",
                label: "Heading",
                required: false,
                translatable: true,
              },
              {
                name: "questions",
                kind: "list",
                label: "Questions",
                required: true,
                translatable: false,
                item_label: "Question",
                fields: [
                  {
                    name: "question",
                    kind: "text",
                    label: "Question",
                    required: true,
                    translatable: true,
                  },
                  {
                    name: "answer",
                    kind: "textarea",
                    label: "Answer",
                    required: true,
                    translatable: true,
                  },
                ],
              },
            ],
            together: [],
          },
          {
            type: "contact_form",
            label: "Contact form",
            description: "Messages arrive under Form messages",
            is_enabled: true,
            fields: [
              {
                name: "heading",
                kind: "text",
                label: "Heading",
                required: true,
                translatable: true,
              },
              {
                name: "intro",
                kind: "textarea",
                label: "Intro",
                required: false,
                translatable: true,
              },
              {
                name: "success_message",
                kind: "textarea",
                label: "Message after sending",
                required: true,
                translatable: true,
              },
            ],
            together: [],
          },
          {
            type: "call_to_action",
            label: "Call to action",
            description: "A short heading and one button",
            is_enabled: true,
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
                name: "button_label",
                kind: "text",
                label: "Button label",
                required: true,
                translatable: true,
              },
              {
                name: "button_link",
                kind: "link",
                label: "Button link",
                required: true,
                translatable: true,
              },
            ],
            together: [["button_label", "button_link"]],
          },
          // The store's own, which are in its Medusa config.
          {
            type: "testimonial",
            label: "Testimonial",
            description: "A quote with a name and photo",
            is_enabled: true,
            fields: [
              {
                name: "quote",
                kind: "textarea",
                label: "Quote",
                required: true,
                translatable: true,
              },
              {
                name: "author",
                kind: "text",
                label: "Name",
                required: false,
                translatable: true,
              },
              {
                name: "photo",
                kind: "image",
                label: "Photo",
                required: false,
                translatable: true,
              },
            ],
            together: [],
          },
          {
            type: "team",
            label: "Team",
            description: "People with their role and photo",
            is_enabled: true,
            fields: [
              {
                name: "heading",
                kind: "text",
                label: "Heading",
                required: false,
                translatable: true,
              },
              {
                name: "members",
                kind: "list",
                label: "Members",
                required: true,
                translatable: false,
                item_label: "Member",
                fields: [
                  {
                    name: "name",
                    kind: "text",
                    label: "Name",
                    required: true,
                    translatable: true,
                  },
                  {
                    name: "role",
                    kind: "text",
                    label: "Role",
                    required: false,
                    translatable: true,
                  },
                  {
                    name: "photo",
                    kind: "image",
                    label: "Photo",
                    required: false,
                    translatable: true,
                  },
                ],
              },
            ],
            together: [],
          },
        ],
        menu_places: [
          { role: "header", name: "Header" },
          { role: "footer", name: "Footer" },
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
