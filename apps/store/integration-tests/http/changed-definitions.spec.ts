/** Pages whose blocks are gone, have changed or are switched off since a start. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { model, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  blockColumns,
  defineBlock,
  field,
  itemColumns,
} from "medusa-plugin-storefront-studio/blocks"
import { registerStoreDefinitions } from "medusa-plugin-storefront-studio/definitions/store-definitions"
import { Team } from "../../src/modules/blocks/models/team"
import { TeamMember } from "../../src/modules/blocks/models/team-member"
import { Testimonial } from "../../src/modules/blocks/models/testimonial"

jest.setTimeout(120 * 1000)

type Row = Record<string, any>

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"

/**
 * What the store defines: its two blocks, where these fields are in place of
 * `author` and `role`. Without one, the field is gone.
 */
const define = (author?: any, role: any = author) => [
  defineBlock({
    type: "testimonial",
    label: "Testimonial",
    module: "blocks",
    model: Testimonial,
    fields: {
      quote: field.textarea({ required: true }),
      ...(author && { author }),
      photo: field.image(),
    },
  }),
  defineBlock({
    type: "team",
    label: "Team",
    module: "blocks",
    model: Team,
    fields: {
      heading: field.text(),
      members: field.list({
        itemLabel: "Member",
        required: true,
        model: TeamMember,
        fields: {
          name: field.text({ required: true }),
          ...(role && { role }),
          photo: field.image(),
        },
      }),
    },
  }),
]
/** What a start of the store with these options does to the registry. */
const start = (blocks: unknown[], disabledBlocks?: string[]) =>
  registerStoreDefinitions(
    { blocks, disabledBlocks },
    { blocks: { resolve: "./src/modules/blocks" } }
  )
const AS_BEFORE = define(field.text())

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config

    beforeEach(async () => {
      start(AS_BEFORE)
      const container = getContainer()
      const { result: channels } = await createSalesChannelsWorkflow(
        container
      ).run({ input: { salesChannelsData: [{ name: "Webshop" }] } })
      const { result: keys } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [{ title: "Key", type: "publishable", created_by: "" }],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: keys[0].id, add: [channels[0].id] },
      })
      storefront = { headers: { "x-publishable-api-key": keys[0].token } }

      const anna = { email: "anna@example.com", password: "supersecret" }
      const { authIdentity } = await container
        .resolve(Modules.AUTH)
        .register("emailpass", { body: anna })
      await createUserAccountWorkflow(container).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email: anna.email },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", anna)
      admin = { headers: { authorization: `Bearer ${data.token}` } }

      const stores = container.resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: [{ locale_code: DE }],
      })
    })
    afterEach(() => {
      start(AS_BEFORE)
    })

    const PAGE = { title: "About", slug: "about" }

    /** An answer in short: each problem as its path and its code. */
    const post = async (path: string, body: object = {}) => {
      const { status, data } = await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
      const inShort = (problems: Row[] = []): string[] =>
        problems.map(({ path, code }) => `${path} ${code}`)
      return {
        status,
        code: data.code,
        entry: data.entry as Row,
        errors: inShort(data.errors),
        warnings: inShort(data.warnings),
      }
    }
    /** A change that has to succeed. */
    const change = async (path: string, body?: object) => {
      const answer = await post(path, body)
      expect(answer).toMatchObject({ status: 200, errors: [] })
      return answer
    }
    const create = async (...blocks: object[]) =>
      await change("", { type: "page", ...PAGE, blocks })
    const send = async (
      { id, draft: { revision, title, slug } }: Row,
      ...blocks: object[]
    ) => await post(`/${id}`, { revision, title, slug, blocks })
    const save = async (entry: Row, ...blocks: object[]) => {
      const answer = await send(entry, ...blocks)
      expect(answer).toMatchObject({ status: 200, errors: [] })
      return answer
    }
    const publish = async ({ id, draft }: Row) =>
      await post(`/${id}/publish`, { revision: draft.revision })
    const expectRefused = (
      answer: Awaited<ReturnType<typeof post>>,
      errors: string[]
    ) =>
      expect(answer).toMatchObject({
        status: 400,
        code: "invalid_content",
        errors,
      })

    /** The page's blocks as a storefront gets them. */
    const visit = async (query = ""): Promise<Row[]> =>
      (await api.get(`/store/content/entries/page/about${query}`, storefront))
        .data.entry.blocks
    /** How many texts the page has to translate, and how many are missing. */
    const counts = async (id: string) => {
      const { data } = await api.get(ENTRIES, { ...admin, params: { id } })
      const [{ total, missing }] = data.entries[0].translation_status
      return { total, missing }
    }

    const inGerman = (texts: Record<string, string>) => ({
      translations: {
        [DE]: Object.fromEntries(
          Object.entries(texts).map(([name, value]) => [name, { value }])
        ),
      },
    })
    const HERO = { type: "hero", fields: { heading: "Hello" } }
    /** Both have a text and its translation that a link cannot have. */
    const QUOTE = {
      type: "testimonial",
      fields: { quote: "Lovely", author: "Ben" },
      ...inGerman({ quote: "Herrlich", author: "Benno" }),
    }
    const PEOPLE = {
      type: "team",
      fields: {
        heading: "Our team",
        members: [
          {
            fields: { name: "Anna", role: "Weaver" },
            ...inGerman({ role: "Weberin" }),
          },
        ],
      },
    }
    /** The same page, live, with the paths of what the tests change. */
    const createLive = async () => {
      const { entry } = await create(HERO, QUOTE, PEOPLE)
      const live = await publish(entry)
      expect(live.status).toBe(200)
      const [hero, quote, people] = entry.draft.blocks
      const [anna] = people.fields.members
      return { entry: live.entry, hero, quote, people, anna }
    }
    type Page = Awaited<ReturnType<typeof createLive>>

    const withFields = (block: Row, fields: Row): Row => ({
      ...block,
      fields: { ...block.fields, ...fields },
    })
    /** The team with another role for its member. */
    const withRole = (people: Row, role: string): Row =>
      withFields(people, {
        members: [withFields(people.fields.members[0], { role })],
      })
    /** The same content as something new, which has no ids. */
    const asNew = ({ id: _id, ...block }: Row): Row => ({
      ...block,
      ...(block.fields.members && {
        fields: {
          ...block.fields,
          members: block.fields.members.map(
            ({ id: _itemId, ...item }: Row) => item
          ),
        },
      }),
    })

    /** Each row of the table in record 0012. */
    const CHANGES: Record<
      string,
      {
        blocks: unknown[]
        /** What a save warns about. */
        problems: (page: Page) => string[]
        /** Whether a publish refuses the same. */
        isRefused: boolean
        /** What a storefront gets of the author and the role. */
        shown: "no block" | "no field" | "nothing in it"
        texts: number
      }
    > = {
      "a type that is gone": {
        blocks: [],
        problems: ({ quote, people }) => [
          `blocks.${quote.id}.type unknown_block`,
          `blocks.${people.id}.type unknown_block`,
        ],
        isRefused: true,
        shown: "no block",
        // Of the page and the hero.
        texts: 2,
      },
      "a field that is gone": {
        blocks: define(),
        problems: ({ quote, people, anna }) => {
          const member = `blocks.${people.id}.fields.members.${anna.id}`
          return [
            `blocks.${quote.id}.fields.author unknown_field`,
            `blocks.${quote.id}.translations.${DE}.author unknown_field`,
            `${member}.fields.role unknown_field`,
            `${member}.translations.${DE}.role unknown_field`,
          ]
        },
        isRefused: false,
        shown: "no field",
        texts: 5,
      },
      "a field with another check": {
        blocks: define(field.link()),
        problems: ({ quote, people, anna }) => {
          const member = `blocks.${people.id}.fields.members.${anna.id}`
          return [
            `blocks.${quote.id}.fields.author invalid_link`,
            `blocks.${quote.id}.translations.${DE}.author invalid_link`,
            `${member}.fields.role invalid_link`,
            `${member}.translations.${DE}.role invalid_link`,
          ]
        },
        isRefused: true,
        shown: "nothing in it",
        // A link is none.
        texts: 5,
      },
    }

    describe.each(Object.entries(CHANGES))("%s", (_name, changed) => {
      const { blocks, problems, isRefused, shown, texts } = changed

      it("is kept by a save, and the page can be worked on", async () => {
        const page = await createLive()
        const { hero, quote, people } = page
        expect(await counts(page.entry.id)).toMatchObject({ total: 7 })
        start(blocks)

        // As it is stored, moved, and beside a change of another block.
        const other = withFields(hero, { heading: "Changed" })
        const { entry, warnings } = await save(
          page.entry,
          people,
          other,
          quote
        )

        expect(entry.draft.blocks).toEqual([people, other, quote])
        expect(warnings.sort()).toEqual(problems(page).sort())
        expect(await counts(entry.id)).toMatchObject({ total: texts })

        // It can be removed.
        const without = await save(entry, other)
        expect(without.entry.draft.blocks).toEqual([other])
        expect(without.warnings).toEqual([])
      })

      it("is refused when it is new or changed", async () => {
        const page = await createLive()
        const { entry, quote, people } = page
        start(blocks)
        /** Without the ids, that are not in the path of something new. */
        const codes = problems(page).map((problem) => problem.split(" ")[1])
        const expectNew = (answer: Awaited<ReturnType<typeof post>>) => {
          expect(answer).toMatchObject({ status: 400, code: "invalid_content" })
          expect(
            answer.errors
              .filter((problem) => !problem.includes(".original "))
              .map((problem) => problem.split(" ")[1])
          ).toEqual(codes)
          expect(answer.errors.join()).not.toContain(quote.id)
        }

        expectNew(await send(entry, asNew(quote), asNew(people)))
        expectNew(
          await post("", {
            type: "page",
            title: "Other",
            slug: "other",
            blocks: [asNew(quote), asNew(people)],
          })
        )

        const [ofQuote, ofPeople] = [quote.id, people.id].map((id) =>
          problems(page).filter((problem) => problem.includes(id))
        )
        const changedQuote = withFields(quote, { author: "Another" })
        expectRefused(await send(entry, changedQuote, people), [ofQuote[0]])
        const changedPeople = withRole(people, "Another")
        expectRefused(await send(entry, quote, changedPeople), [ofPeople[0]])
        // A translation of it too.
        const translated = {
          ...quote,
          translations: { [DE]: { author: { value: "Neu", original: "Ben" } } },
        }
        expectRefused(await send(entry, translated, people), [
          ofQuote[1] ?? ofQuote[0],
        ])
      })

      it(
        isRefused
          ? "is refused by a publish, with the same path and code"
          : "does not stop a publish, which goes without it",
        async () => {
          const page = await createLive()
          const { hero, quote, people } = page
          start(blocks)
          const { entry } = await save(page.entry, quote, people)

          const published = await publish(entry)

          if (isRefused) {
            expectRefused(published, problems(page))
            // What is live has not changed.
            expect((await visit())[0].id).toBe(hero.id)
          } else {
            expect(published).toMatchObject({ status: 200, errors: [] })
            expect((await visit()).map(({ id }) => id)).toEqual([
              quote.id,
              people.id,
            ])
          }
          // The draft keeps it either way.
          const { data } = await api.get(`${ENTRIES}/${entry.id}`, admin)
          expect(data.entry.draft.blocks).toEqual([quote, people])
        }
      )

      it("is not in the answer of the Store API", async () => {
        const { hero, quote } = await createLive()
        start(blocks)

        for (const query of ["", `?locale=${DE}`]) {
          const live = await visit(query)
          expect(live[0].id).toBe(hero.id)
          if (shown === "no block") {
            expect(live).toHaveLength(1)
            continue
          }
          expect(live).toHaveLength(3)
          const [, { id, fields }, people] = live
          const [member] = people.fields.members
          expect(id).toBe(quote.id)
          expect(fields.quote).toBe(query ? "Herrlich" : "Lovely")
          expect(member.fields.name).toBe("Anna")
          for (const [values, name] of [
            [fields, "author"],
            [member.fields, "role"],
          ]) {
            expect(name in values).toBe(shown === "nothing in it")
            expect(values[name] ?? null).toBeNull()
          }
        }
      })

      it("works again when the definition comes back", async () => {
        const page = await createLive()
        const { quote, people } = page
        const before = (await visit(`?locale=${DE}`)).slice(1)
        start(blocks)
        const kept = await save(page.entry, quote, people)

        start(AS_BEFORE)

        const { entry, warnings } = await save(kept.entry, quote, people)
        expect(warnings).toEqual([])
        expect(await counts(entry.id)).toEqual({ total: 6, missing: 3 })
        expect((await publish(entry)).status).toBe(200)
        expect(await visit(`?locale=${DE}`)).toEqual(before)
        const changedQuote = withFields(quote, { author: "Another" })
        await save(entry, changedQuote, people)
      })

      it("comes with a version that is restored", async () => {
        const page = await createLive()
        const { hero, quote, people } = page
        const { entry } = await save(page.entry, hero)
        start(blocks)

        const { entry: restored, warnings } = await change(
          `/${entry.id}/versions/1/restore`,
          { revision: entry.draft.revision }
        )

        expect(restored.draft.blocks).toEqual([hero, quote, people])
        expect(warnings.sort()).toEqual(problems(page).sort())
        // From then on it is what is stored.
        const again = await save(restored, quote, hero, people)
        expect(again.warnings.sort()).toEqual(problems(page).sort())
      })

      it("comes with a copy of the page, except for a type that is gone", async () => {
        const { entry, hero, quote, people } = await createLive()
        start(blocks)

        const { entry: copy } = await change(`/${entry.id}/duplicate`)

        const copied = copy.draft.blocks as Row[]
        const expected = shown === "no block" ? [hero] : [hero, quote, people]
        expect(copied.map(asNew)).toEqual(expected.map(asNew))
        const ids = expected.map(({ id }) => id)
        expect(copied.filter(({ id }) => ids.includes(id))).toEqual([])
        // It is stored so, and can be saved so.
        const { warnings } = await save(copy, ...copied)
        expect(warnings).toHaveLength(shown === "no block" ? 0 : 4)
      })
    })

    it("a list that is gone is kept, but is not in a copy", async () => {
      const { entry, people, anna } = await createLive()
      const [quote] = AS_BEFORE
      const team = defineBlock({
        type: "team",
        label: "Team",
        module: "blocks",
        model: Team,
        fields: { heading: field.text() },
      })
      start([quote, team])

      const { entry: saved, warnings } = await save(entry, people)
      expect(saved.draft.blocks).toEqual([people])
      expect(warnings).toEqual([
        `blocks.${people.id}.fields.members unknown_field`,
      ])
      expectRefused(await send(saved, withRole(people, "Another")), warnings)
      expect(await counts(entry.id)).toMatchObject({ total: 2 })

      const { entry: copy } = await change(`/${entry.id}/duplicate`)
      expect(copy.draft.blocks).toEqual([
        {
          ...people,
          id: expect.stringMatching(/^team_/),
          fields: { heading: "Our team" },
        },
      ])

      // The member has its id when the list comes back.
      start(AS_BEFORE)
      const { entry: back } = await save(saved, people)
      expect(back.draft.blocks[0].fields.members[0].id).toBe(anna.id)
      expect((await publish(back)).status).toBe(200)
    })

    describe("a table that is another one now", () => {
      const text = () => model.text().translatable().default("")
      /** The same definitions, whose tables have other id prefixes. */
      const otherPrefixes = () => {
        const [quote, team] = define(field.text()) as Row[]
        const { members } = team.fields
        return [
          {
            ...quote,
            model: model.define("testimonial", {
              ...blockColumns("praise"),
              quote: text(),
              author: text(),
              photo: text(),
            }),
          },
          {
            ...team,
            model: model.define("team", {
              ...blockColumns("crew"),
              heading: text(),
            }),
            fields: {
              ...team.fields,
              members: {
                ...members,
                model: model.define("team_member", {
                  ...itemColumns("crewmember"),
                  name: text(),
                  role: text(),
                  photo: text(),
                }),
              },
            },
          },
        ]
      }

      it("keeps the ids in a save, a restore and a publish", async () => {
        const page = await createLive()
        const { hero, quote, people, anna } = page
        start(otherPrefixes())

        const changed = withFields(quote, { quote: "Changed" })
        const moved = withFields(people, {
          members: [{ fields: { name: "Carl", role: "" } }, anna],
        })
        const saved = await save(page.entry, moved, changed)
        expect(saved.warnings).toEqual([])
        const [team, testimonial] = saved.entry.draft.blocks
        expect([team.id, testimonial.id]).toEqual([people.id, quote.id])
        // Only what is new has the new prefix.
        expect(team.fields.members.map(({ id }: Row) => id)).toEqual([
          expect.stringMatching(/^crewmember_/),
          anna.id,
        ])
        expect((await publish(saved.entry)).status).toBe(200)
        const live = await visit(`?locale=${DE}`)
        expect(live).toMatchObject([
          {
            id: people.id,
            fields: {
              members: [
                { fields: { name: "Carl" } },
                { id: anna.id, fields: { role: "Weberin" } },
              ],
            },
          },
          { id: quote.id, fields: { quote: "Herrlich", author: "Benno" } },
        ])

        // Also when the draft does not have them any more.
        const { entry: without } = await save(saved.entry, hero)
        const restored = await change(`/${without.id}/versions/1/restore`, {
          revision: without.draft.revision,
        })
        expect(restored.entry.draft.blocks).toEqual([hero, quote, people])
        expect((await publish(restored.entry)).status).toBe(200)
        expect((await visit()).map(({ id }) => id)).toEqual([
          hero.id,
          quote.id,
          people.id,
        ])
      })

      it("refuses an old id where it is not stored", async () => {
        const { entry, quote, people, anna } = await createLive()
        start(otherPrefixes())

        // Under another type, as something new, and in another block.
        expectRefused(await send(entry, { ...PEOPLE, id: quote.id }), [
          "blocks.0.id invalid_id",
        ])
        expectRefused(
          await send(entry, quote, { ...QUOTE, id: `${quote.id}x` }),
          ["blocks.1.id invalid_id"]
        )
        expectRefused(
          await send(entry, withFields(people, { members: [] }), {
            ...PEOPLE,
            fields: { heading: "", members: [anna] },
          }),
          ["blocks.1.fields.members.0.id invalid_id"]
        )
        const { entry: without } = await save(entry, people)
        expectRefused(await send(without, people, quote), [
          "blocks.1.id invalid_id",
        ])
      })

      it("takes the block of a type with another model", async () => {
        const { entry, quote } = await createLive()
        start([
          defineBlock({
            type: "testimonial",
            label: "Testimonial",
            module: "blocks",
            model: Team,
            fields: { heading: field.text() },
          }),
        ])

        const block = withFields(quote, { heading: "Hello" })
        const saved = await save(entry, block)
        expect(saved.entry.draft.blocks).toEqual([block])
        expect((await publish(saved.entry)).status).toBe(200)

        expect(await visit()).toEqual([
          { id: quote.id, type: "testimonial", fields: { heading: "Hello" } },
        ])
        expect((await publish(saved.entry)).status).toBe(200)
      })
    })

    it("a translation alone can be what does not pass", async () => {
      const { entry } = await create({
        type: "testimonial",
        fields: { quote: "Lovely", author: "/ben" },
        ...inGerman({ author: "Benno" }),
      })
      expect((await publish(entry)).status).toBe(200)
      start(define(field.link()))
      const [quote] = entry.draft.blocks
      const problem = `blocks.${quote.id}.translations.${DE}.author invalid_link`

      // The original is shown in its place.
      const [live] = await visit(`?locale=${DE}`)
      expect(live.fields.author).toEqual({ url: "/ben" })
      const saved = await save(entry, quote)
      expect(saved.warnings).toEqual([problem])
      expectRefused(await publish(saved.entry), [problem])

      const repaired = await save(saved.entry, {
        ...quote,
        translations: { [DE]: { author: { value: "/benno" } } },
      })
      expect(repaired.warnings).toEqual([])
      expect((await publish(repaired.entry)).status).toBe(200)
      const [german] = await visit(`?locale=${DE}`)
      expect(german.fields.author).toEqual({ url: "/benno" })
    })

    it("a field that comes back after a publish still has its live text", async () => {
      const { entry, quote } = await createLive()
      start(define())
      const { entry: saved } = await save(entry, quote)
      expect((await publish(saved)).status).toBe(200)

      start(AS_BEFORE)

      // The publish could not say anything about the field, in Medusa neither.
      const [{ fields }] = await visit(`?locale=${DE}`)
      expect(fields.author).toBe("Benno")
      const translated = (value: string) => ({
        ...quote,
        translations: { [DE]: { author: { value, original: "Ben" } } },
      })
      const other = await save(saved, translated("Neu"))
      const path = `blocks.${quote.id}.translations.${DE}.author`
      expect(other.entry.medusa_edits).toMatchObject([
        { path, published: "", medusa: "Benno" },
      ])
      expectRefused(await publish(other.entry), [`${path} changed_in_medusa`])
      const same = await save(other.entry, translated("Benno"))
      expect((await publish(same.entry)).status).toBe(200)
    })

    it("a stale save gets the conflict, not the problems", async () => {
      const { entry, hero, quote, people } = await createLive()
      await save(entry, hero)
      start([])

      const { status, code } = await send(entry, hero, quote, people)

      expect({ status, code }).toEqual({
        status: 409,
        code: "revision_conflict",
      })
    })

    describe("a block that is switched off", () => {
      const DISABLED = ["hero", "testimonial"]

      it("cannot be added, by a save or a create", async () => {
        const { entry, hero, quote, people } = await createLive()
        start(AS_BEFORE, DISABLED)

        const { data } = await api.get("/admin/content/definitions", admin)
        expect(
          data.block_types.flatMap(({ type, is_enabled }: Row) =>
            is_enabled ? [] : [type]
          )
        ).toEqual(DISABLED)

        expectRefused(await send(entry, hero, quote, people, asNew(quote)), [
          "blocks.3.type disabled_block",
        ])
        expectRefused(
          await post("", { type: "page", ...PAGE, blocks: [HERO, PEOPLE] }),
          ["blocks.0.type disabled_block"]
        )

        // One that was removed is new when it comes back.
        const { entry: without } = await save(entry, people)
        expectRefused(await send(without, people, quote), [
          `blocks.${quote.id}.type disabled_block`,
        ])
      })

      it("is changed, published, copied and restored where it is", async () => {
        const { entry, hero, quote, people } = await createLive()
        start(AS_BEFORE, DISABLED)

        const changed = withFields(quote, { quote: "Changed" })
        const saved = await save(entry, changed, hero)
        expect(saved.warnings).toEqual([])
        expect((await publish(saved.entry)).status).toBe(200)
        expect((await visit()).map(({ fields }) => fields)).toMatchObject([
          { quote: "Changed" },
          { heading: "Hello" },
        ])

        const { entry: copy } = await change(`/${entry.id}/duplicate`)
        expect(copy.draft.blocks.map(asNew)).toEqual([changed, hero].map(asNew))
        expect((await save(copy, ...copy.draft.blocks)).warnings).toEqual([])

        const restored = await change(`/${entry.id}/versions/1/restore`, {
          revision: saved.entry.draft.revision,
        })
        expect(restored.entry.draft.blocks).toEqual([hero, quote, people])
        expect(restored.warnings).toEqual([])
      })
    })
  },
})
