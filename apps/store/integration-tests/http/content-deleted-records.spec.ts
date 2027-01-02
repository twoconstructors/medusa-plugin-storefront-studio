/** What happens to the content of a collection or a category that is deleted. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  deleteCollectionsWorkflow,
  deleteProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  EntryEvents,
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioDeleteRecordEntryWorkflow,
  storefrontStudioPublishEntryWorkflow,
  storefrontStudioSaveDraftWorkflow,
} from "medusa-plugin-storefront-studio/workflows"
import { DE, helpersOf, rich, until, type Row } from "./helpers"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: (suite) => {
    const { dbConnection, getContainer } = suite
    const { products, rows, untilWaiting, setStoreLocales } = helpersOf(suite)

    let events: Row[]
    /** The ids of the records that are described. */
    const described = async (): Promise<string[]> =>
      (await rows("storefront_studio_entry"))
        .map(({ record_id }) => record_id)
        .sort()
    const untilDescribed = async (...ids: string[]) =>
      await until(
        async () =>
          JSON.stringify(await described()) === JSON.stringify(ids.sort())
      )

    const record = async ({ data }: { data: unknown }) => {
      events.push(data as Row)
    }
    const bus = () => getContainer().resolve(Modules.EVENT_BUS)

    beforeEach(async () => {
      await setStoreLocales("en-US", DE)
      events = []
      bus().subscribe(EntryEvents.DELETED, record, { subscriberId: "test" })
    })
    afterEach(() => {
      bus().unsubscribe(EntryEvents.DELETED, record, { subscriberId: "test" })
    })

    describe.each(["collection", "category"] as const)("of a %s", (type) => {
      const add = async (...names: string[]): Promise<string[]> =>
        (type === "collection"
          ? await products().createProductCollections(
              names.map((title) => ({ title }))
            )
          : await products().createProductCategories(
              names.map((name) => ({ name }))
            )
        ).map(({ id }) => id)
      const remove = async (...ids: string[]) =>
        type === "collection"
          ? await deleteCollectionsWorkflow(getContainer()).run({
              input: { ids },
            })
          : await deleteProductCategoriesWorkflow(getContainer()).run({
              input: ids,
            })
      /** Without the event, so that only what a test runs is about it. */
      const removeQuietly = async (id: string) =>
        await (type === "collection"
          ? products().softDeleteProductCollections([id])
          : products().softDeleteProductCategories([id]))
      const create = async (id: string): Promise<Row> =>
        (
          await storefrontStudioCreateEntryWorkflow(getContainer()).run({
            input: { type, [`${type}_id`]: id, user_id: null },
          })
        ).result.entry

      it("is deleted with all that it has, and nothing else is", async () => {
        const [first, second, other] = await add("First", "Second", "Other")
        const { id } = await create(first!)
        await storefrontStudioSaveDraftWorkflow(getContainer()).run({
          input: {
            id,
            revision: 1,
            user_id: null,
            content: {
              fields: { description: rich("Light") },
              translations: {
                [DE]: { fields: { description: { value: rich("Leicht") } } },
              },
              blocks: [{ type: "hero", fields: { heading: "Sale" } }],
            },
          },
        })
        await storefrontStudioPublishEntryWorkflow(getContainer()).run({
          input: { id, revision: 2, user_id: null },
        })
        await create(second!)
        const { id: otherId } = await create(other!)

        await remove(first!, second!)

        await untilDescribed(other!)
        await until(() => events.length === 2)
        expect(events.map((data) => data[`${type}_id`]).sort()).toEqual(
          [first, second].sort()
        )
        expect(events.find((data) => data.id === id)).toEqual({
          id,
          type,
          product_id: null,
          collection_id: null,
          category_id: null,
          [`${type}_id`]: first,
          slug: null,
          locales: [],
        })
        expect(await rows(`storefront_studio_${type}_content`)).toEqual([])
        expect(await rows("storefront_studio_hero")).toEqual([])
        expect(await rows("storefront_studio_entry_version")).toMatchObject([
          { entry_id: otherId },
        ])
        expect(
          (await rows("translation")).filter(
            ({ reference, deleted_at }) =>
              reference.startsWith("storefront_studio_") && deleted_at === null
          )
        ).toEqual([])
      })

      it("stays while the record is there, or is there again", async () => {
        const [id] = await add("First")
        const entry = await create(id!)
        const run = () =>
          storefrontStudioDeleteRecordEntryWorkflow(getContainer()).run({
            input: { type, record_id: id! },
          })
        expect((await run()).result.deleted).toBeNull()

        await removeQuietly(id!)
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select id from storefront_studio_entry where id = ? for update",
          [entry.id]
        )
        // It has seen that the record is gone, and waits for the entry.
        const deleting = run()
        await untilWaiting()
        await (type === "collection"
          ? products().restoreProductCollections([id!])
          : // Medusa's own method does not find a category that is deleted.
            dbConnection.raw(
              "update product_category set deleted_at = null where id = ?",
              [id]
            ))
        await holder.commit()

        expect((await deleting).result.deleted).toBeNull()
        expect(await described()).toEqual([id])

        await removeQuietly(id!)
        expect((await run()).result.deleted).toMatchObject({
          id: entry.id,
          [`${type}_id`]: id,
        })
        expect(await described()).toEqual([])
      })

      it("is not made when the record goes before it is stored", async () => {
        const [id] = await add("First")
        const holder = await dbConnection.transaction()
        await holder.raw(
          "select pg_advisory_xact_lock(hashtextextended(?, 0))",
          [`storefront_studio_record:${type}:${id}`]
        )

        // It has read the record, and waits for the lock.
        const creating = create(id!).catch((error) => error)
        await untilWaiting()
        await removeQuietly(id!)
        await holder.commit()

        expect(await creating).toMatchObject({
          type: "not_found",
          message: `There is no ${type} with the id "${id}".`,
        })
        expect(await described()).toEqual([])
      })
    })
  },
})
