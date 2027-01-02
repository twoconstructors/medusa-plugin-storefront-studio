import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { DmlEntity } from "@medusajs/framework/utils"
import { TABLE_PREFIX } from "medusa-plugin-storefront-studio/constants"
import {
  blockTypes,
  contentTypes,
  listsOf,
} from "medusa-plugin-storefront-studio/definitions/index"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"
import { NO_IDS, rowsOf } from "../rows"

jest.setTimeout(120 * 1000)

const TRANSLATABLE = ["text", "textarea", "rich_text", "image", "link"]

const toTableName = (model: string) =>
  model.replace(/(?<!^)([A-Z])/g, "_$1").toLowerCase()

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer }) => {
    const service = () =>
      getContainer().resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)

    /** Every column of the tables with the prefix, as `table.column`. */
    const columns = async (prefix = TABLE_PREFIX): Promise<string[]> => {
      const { rows } = await dbConnection.raw(
        `select table_name || '.' || column_name as name
         from information_schema.columns
         where table_schema = 'public' and starts_with(table_name, ?)`,
        [prefix]
      )
      return rows.map(({ name }) => name)
    }

    describe("content tables", () => {
      it("are there in a new store", async () => {
        const tables = (await columns()).map((name) => name.split(".")[0])

        expect([...new Set(tables)].sort()).toEqual([
          "storefront_studio_call_to_action",
          "storefront_studio_category_content",
          "storefront_studio_collection_content",
          "storefront_studio_contact_form",
          "storefront_studio_entry",
          "storefront_studio_entry_channel",
          "storefront_studio_entry_locale",
          "storefront_studio_entry_translation",
          "storefront_studio_entry_version",
          "storefront_studio_faq",
          "storefront_studio_faq_item",
          "storefront_studio_form_submission",
          "storefront_studio_hero",
          "storefront_studio_image",
          "storefront_studio_image_usage",
          "storefront_studio_image_with_text",
          "storefront_studio_menu",
          "storefront_studio_menu_item",
          "storefront_studio_old_address",
          "storefront_studio_page",
          "storefront_studio_placement",
          "storefront_studio_post",
          "storefront_studio_post_category",
          "storefront_studio_post_in_category",
          "storefront_studio_product_description",
          "storefront_studio_product_grid",
          "storefront_studio_product_in_entry",
          "storefront_studio_redirect",
          "storefront_studio_rich_text",
          "storefront_studio_settings",
          "storefront_studio_social_link",
        ])
      })

      it("all carry entry_id, except the entry's own, the library's and the redirects'", async () => {
        const names = await columns()
        const tables = new Set(names.map((name) => name.split(".")[0]))
        const without = [...tables].filter(
          (table) => !names.includes(`${table}.entry_id`)
        )

        expect(without.sort()).toEqual([
          "storefront_studio_entry",
          "storefront_studio_image",
          "storefront_studio_redirect",
        ])
      })

      it("have index names that PostgreSQL did not have to cut", async () => {
        const { rows } = await dbConnection.raw(
          `select indexname as name, indexdef as definition from pg_indexes
           where schemaname = 'public' and starts_with(tablename, ?)`,
          [TABLE_PREFIX]
        )
        const names: string[] = rows.map(({ name }) => name)

        expect(names).toEqual(
          expect.arrayContaining([
            "IDX_storefront_studio_entry_channel_unique",
            // For the public list and its channels.
            "IDX_storefront_studio_entry_type_published_at_id",
            "IDX_storefront_studio_entry_channel_sales_channel_id",
            // For an address in a language.
            "IDX_storefront_studio_entry_locale_slug_locale",
            // For where an image is used.
            "IDX_storefront_studio_image_usage_image_id",
            // For the live entries that show a product.
            "IDX_storefront_studio_product_in_entry_product_id",
          ])
        )
        // As the list asks for what is live, or PostgreSQL would not use it. The
        // migration has this by hand.
        expect(
          rows.find(
            ({ name }) =>
              name === "IDX_storefront_studio_entry_type_published_at_id"
          ).definition
        ).toContain("(published_at IS NOT NULL)")
        // PostgreSQL cuts a longer name to 63 bytes and gives no error, so a
        // name of exactly 63 is one that was too long.
        expect(names.filter((name) => Buffer.byteLength(name) >= 63)).toEqual([])
      })
    })

    describe("versions", () => {
      const version = {
        entry_id: "entry_1",
        revision: 1,
        title: "",
        slug: "",
        ...NO_IDS,
        content: { title: "", slug: "", fields: {}, blocks: [] },
      }

      it("refuses a second draft for one entry", async () => {
        await rowsOf(service(), "EntryVersion").create([
          { ...version, status: "draft" },
          { ...version, status: "draft", entry_id: "entry_2" },
          { ...version, status: "published", number: 1 },
          { ...version, status: "published", number: 2 },
        ])

        await expect(
          rowsOf(service(), "EntryVersion").create({
           ...NO_IDS,
            ...version,
            status: "draft",
          })
        ).rejects.toThrow(/already exists/)
        // Past the service too: it is the database that refuses.
        await expect(
          dbConnection.raw(
            `insert into storefront_studio_entry_version
               (id, entry_id, status, revision, title, slug, entry_ids, block_ids, content)
             values ('v', 'entry_1', 'draft', 1, '', '', '{}', '{}', '{}')`
          )
        ).rejects.toMatchObject({
          code: "23505",
          constraint: "IDX_storefront_studio_entry_version_entry_id_unique",
        })
      })

      it("refuses a number that the entry already has", async () => {
        const published = { ...version, status: "published" as const, number: 1 }
        await rowsOf(service(), "EntryVersion").create(published)

        await expect(
          rowsOf(service(), "EntryVersion").create(published)
        ).rejects.toThrow(/already exists/)
      })

      // Medusa's behaviour, not ours: docs/medusa-notes.md relies on it.
      it("merges content on a generated update and replaces it on an upsert", async () => {
        const block = (id: string, fields: Record<string, string>) => ({
          id,
          type: "hero",
          locales: null,
          fields,
        })
        const before = {
          ...version.content,
          fields: { seo_title: "Old", dropped: "x" },
          blocks: [block("a", { heading: "A", dropped: "x" }), block("b", {})],
        }
        const after = {
          ...version.content,
          fields: { seo_title: "New" },
          blocks: [block("a", { heading: "A" })],
        }
        const stored = async (id: string) => {
          const { rows } = await dbConnection.raw(
            "select revision, content from storefront_studio_entry_version where id = ?",
            [id]
          )
          return rows[0]
        }
        const { id } = await rowsOf(service(), "EntryVersion").create({
         ...NO_IDS,
          ...version,
          status: "draft",
          content: before,
        })

        await rowsOf(service(), "EntryVersion").update({
          id,
          content: after,
        })
        expect(await stored(id)).toEqual({
          revision: 1,
          content: { ...after, fields: { seo_title: "New", dropped: "x" } },
        })

        const { storefrontStudioEntryVersionService: versions } = (
          service() as unknown as {
            __container__: {
              storefrontStudioEntryVersionService: {
                upsert(data: Record<string, unknown>): Promise<unknown>
              }
            }
          }
        ).__container__
        await versions.upsert({ id, revision: 2, content: after })
        expect(await stored(id)).toEqual({ revision: 2, content: after })
      })
    })

    describe("placements", () => {
      const place = async (
        role: string,
        sales_channel_id: string | null,
        entry_id: string
      ) =>
        await rowsOf(service(), "Placement").create({
          role,
          sales_channel_id,
          entry_id,
        })

      it("allow one default per role and one for each channel", async () => {
        await place("homepage", null, "entry_1")
        await place("homepage", "sc_1", "entry_1")
        await place("homepage", "sc_2", "entry_1")
        await place("settings", null, "entry_1")
        await place("settings", "sc_1", "entry_1")

        await expect(place("homepage", null, "entry_2")).rejects.toThrow(
          /already exists/
        )
        await expect(place("homepage", "sc_1", "entry_2")).rejects.toThrow(
          /already exists/
        )
        expect(await service().listStorefrontStudioPlacements()).toHaveLength(5)
      })
    })

    describe("the methods that Medusa generates", () => {
      it("read, and refuse to write", async () => {
        const entry = await rowsOf(service(), "Entry").create({ type: "page" })
        const methods = Object.getOwnPropertyNames(
          Object.getPrototypeOf(Object.getPrototypeOf(service()))
        ).filter((name) => name.includes("StorefrontStudio"))
        const writes = methods.filter(
          (name) => !/^(retrieve|list|listAndCount)Storefront/.test(name)
        )
        const generated = service() as unknown as Record<
          string,
          (data: unknown) => Promise<unknown>
        >

        // Five for each model.
        expect(writes).toHaveLength(31 * 5)
        for (const name of writes) {
          await expect(generated[name]([entry.id])).rejects.toMatchObject({
            type: "not_allowed",
            message: expect.stringContaining(name),
          })
        }
        expect(
          await service().listAndCountStorefrontStudioEntries({ id: entry.id })
        ).toMatchObject([[{ id: entry.id, type: "page" }], 1])
      })

      it("read the relations of entries, whose rows go with them", async () => {
        const [post, category] = await rowsOf(service(), "Entry").create([
          { type: "post" },
          { type: "post_category" },
        ])
        await rowsOf(service(), "PostInCategory").create({
          entry_id: post.id,
          category_id: category.id,
          rank: 0,
        })
        await rowsOf(service(), "ProductInEntry").create({
          entry_id: post.id,
          reference: "storefront_studio_product_grid",
          reference_id: "grid",
          field: "products",
          product_id: "prod_1",
          rank: 0,
        })

        const { data } = await getContainer()
          .resolve("query")
          .graph({
            entity: "storefront_studio_entry",
            fields: ["id", "in_categories.category_id", "products.product_id"],
            filters: { id: post.id },
          })
        expect(data).toMatchObject([
          {
            id: post.id,
            in_categories: [{ category_id: category.id }],
            products: [{ product_id: "prod_1" }],
          },
        ])

        await dbConnection.raw(
          "delete from storefront_studio_entry where id = ?",
          [post.id]
        )
        expect(await service().listStorefrontStudioPostInCategories()).toEqual(
          []
        )
        expect(await service().listStorefrontStudioProductInEntries()).toEqual(
          []
        )
      })
    })

    describe("an entry that is live", () => {
      it("is read from the tables that its type can have, and a draft from none", async () => {
        const { entry } = await service().createEntry({
          type: "post_category",
          user_id: null,
          content: {
            title: "Care",
            slug: "care",
            sales_channel_ids: null,
            translations: {},
            fields: {},
            blocks: [],
          },
        } as unknown as Parameters<StorefrontStudioService["createEntry"]>[0])
        const tables = (service() as unknown as { __container__: object })
          .__container__ as Record<string, { list: () => Promise<unknown> }>
        const spies = Object.keys(tables)
          .filter((name) => /^storefrontStudio\w+Service$/.test(name))
          .map((name) => [name, jest.spyOn(tables[name], "list")] as const)
        const asked = async () => {
          spies.forEach(([, spy]) => spy.mockClear())
          await service().findLiveEntryById(entry.id, [], null)
          return spies
            .filter(([, spy]) => spy.mock.calls.length > 0)
            .map(([name]) => name.replace(/^storefrontStudio|Service$/g, ""))
            .sort()
        }

        try {
          expect(await asked()).toEqual(["Entry"])
          await rowsOf(service(), "Entry").update({
            id: entry.id,
            published_at: new Date(),
          })
          expect(await asked()).toEqual([
            "Entry",
            "EntryChannel",
            "EntryLocale",
            "PostCategory",
            "ProductInEntry",
          ])
        } finally {
          spies.forEach(([, spy]) => spy.mockRestore())
        }
      })
    })

    describe("models", () => {
      it("each have an id prefix that no other model in the store has", () => {
        const prefixes = MedusaModule.getAllJoinerConfigs().flatMap((config) =>
          Object.entries(config.idPrefixToEntityName ?? {}).map(
            ([prefix, model]) => ({ prefix, model })
          )
        )
        const own = prefixes.filter(({ model }) =>
          model.startsWith("StorefrontStudio")
        )

        expect(own.map(({ model }) => model).sort()).toEqual([
          "StorefrontStudioCallToAction",
          "StorefrontStudioCategoryContent",
          "StorefrontStudioCollectionContent",
          "StorefrontStudioContactForm",
          "StorefrontStudioEntry",
          "StorefrontStudioEntryChannel",
          "StorefrontStudioEntryLocale",
          "StorefrontStudioEntryTranslation",
          "StorefrontStudioEntryVersion",
          "StorefrontStudioFaq",
          "StorefrontStudioFaqItem",
          "StorefrontStudioFormSubmission",
          "StorefrontStudioHero",
          "StorefrontStudioImage",
          "StorefrontStudioImageUsage",
          "StorefrontStudioImageWithText",
          "StorefrontStudioMenu",
          "StorefrontStudioMenuItem",
          "StorefrontStudioOldAddress",
          "StorefrontStudioPage",
          "StorefrontStudioPlacement",
          "StorefrontStudioPost",
          "StorefrontStudioPostCategory",
          "StorefrontStudioPostInCategory",
          "StorefrontStudioProductDescription",
          "StorefrontStudioProductGrid",
          "StorefrontStudioProductInEntry",
          "StorefrontStudioRedirect",
          "StorefrontStudioRichText",
          "StorefrontStudioSettings",
          "StorefrontStudioSocialLink",
        ])
        for (const { prefix, model } of own) {
          expect(prefixes.filter((other) => other.prefix === prefix)).toEqual([
            { prefix, model },
          ])
        }
      })

      it("have a column for each field, translatable if it is a text, an image or a link", async () => {
        // Of every table: those of the store's own blocks have no prefix.
        const names = await columns("")
        const translatable = new Map(
          DmlEntity.getTranslatableEntities().map(({ entity, fields }) => [
            entity,
            [...fields].sort(),
          ])
        )

        const definitions = [...contentTypes.values(), ...blockTypes.values()]
        for (const definition of [
          ...definitions,
          ...definitions.flatMap((definition) =>
            listsOf(definition).map(([, list]) => list)
          ),
        ]) {
          const table = toTableName(definition.model)
          // The items of a list are in a table of their own, and so are the
          // categories of a post and the products of any field.
          const fields = Object.entries(definition.fields).filter(
            ([, { kind }]) => !["list", "entries", "products"].includes(kind)
          )

          expect(names).toEqual(
            expect.arrayContaining(fields.map(([name]) => `${table}.${name}`))
          )
          // Medusa does not list a model without any, such as that of a menu.
          expect(translatable.get(definition.model) ?? []).toEqual(
            fields
              .filter(([, { kind }]) => TRANSLATABLE.includes(kind))
              // The store wants this one to be the same in every language.
              .filter(([name]) => `${table}.${name}` !== "shop_location.phone")
              .map(([name]) => name)
              .sort()
          )
        }
        expect(translatable.get("StorefrontStudioEntry")).toEqual(["title"])
      })

      it("store an empty optional text as an empty text", async () => {
        const page = await rowsOf(service(), "Page").create({
          entry_id: "entry_1",
        })

        expect(page).toMatchObject({
          seo_title: "",
          seo_description: "",
          seo_image: "",
          hide_from_search: false,
        })
      })
    })
  },
})
