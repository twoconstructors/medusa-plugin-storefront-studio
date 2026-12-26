/** The questions of an FAQ block: a list whose items have rows of their own. */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import { storefrontStudioPublishEntryWorkflow } from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const ENTRIES = "/admin/content/entries"
const DE = "de-DE"
const FR = "fr-FR"

const failStep = createStep(
  "test-fail-lists",
  async (): Promise<StepResponse<null>> => {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingPublishWorkflow = createWorkflow(
  "failing-publish-lists",
  function (input: { id: string; revision: number; user_id: string | null }) {
    const published = storefrontStudioPublishEntryWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(published)
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    type Config = { headers: Record<string, string> }
    let admin: Config
    let storefront: Config

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)

    const post = async (path: string, body: object = {}): Promise<any> =>
      await api
        .post(`${ENTRIES}${path}`, body, admin)
        .catch(({ response }) => response)
    /** A change that has to succeed. Gives back the entry. */
    const change = async (path: string, body: object = {}): Promise<Row> => {
      const { status, data } = await post(path, body)
      expect({ path, status, errors: data.errors }).toEqual({
        path,
        status: 200,
      })
      return data.entry
    }
    const get = async (id: string): Promise<Row> =>
      (await api.get(`${ENTRIES}/${id}`, admin)).data.entry

    const HELP = { title: "Help", slug: "help" }
    const create = async (...blocks: object[]) =>
      await change("", { type: "page", ...HELP, blocks })
    /** What a save of these blocks sends. */
    const draft = (revision: number, ...blocks: object[]) => ({
      revision,
      ...HELP,
      blocks,
    })
    const save = async (id: string, revision: number, ...blocks: object[]) =>
      await change(`/${id}`, draft(revision, ...blocks))
    const publish = async (id: string, revision = 1) =>
      await change(`/${id}/publish`, { revision })
    /** The path and the code of each error of an answer. */
    const problems = ({ status, data }: Row): string[] => {
      expect({ status, code: data.code }).toEqual({
        status: 400,
        code: "invalid_content",
      })
      return data.errors.map(({ path, code }: Row) => `${path} ${code}`)
    }

    const question = (text: string, more: object = {}) => ({
      fields: { question: text, answer: `${text} Yes.` },
      ...more,
    })
    const inGerman = (texts: Record<string, object>, locale = DE) => ({
      translations: { [locale]: texts },
    })
    const faq = (questions: object[], more: object = {}) => ({
      type: "faq",
      fields: { heading: "Questions", questions },
      ...more,
    })
    /** The same block with other questions. */
    const withQuestions = (block: Row, questions: object[]) => ({
      ...block,
      fields: { ...block.fields, questions },
    })
    const questionsOf = (entry: Row, block = 0): Row[] =>
      entry.draft.blocks[block].fields.questions
    const idsOf = (rows: Row[]): string[] => rows.map(({ id }) => id)

    /** The blocks of the page as a storefront gets them. */
    const visit = async (query = ""): Promise<Row[]> =>
      (await api.get(`/store/content/entries/page/help${query}`, storefront))
        .data.entry.blocks
    const rows = async (table = "faq_item"): Promise<Row[]> =>
      (
        await dbConnection.raw(
          `select * from storefront_studio_${table} order by block_id, rank`
        )
      ).rows
    /** The German texts of a row, as Medusa has them. */
    const inMedusa = async (reference_id: string): Promise<Row | undefined> =>
      (await medusa().listTranslations({ reference_id, locale_code: DE }))[0]
        ?.translations as Row | undefined
    /** Writes texts as Medusa's own screen does. */
    const edit = async (id: string, translations: Record<string, string>) => {
      const [found] = await medusa().listTranslations({
        reference_id: id,
        locale_code: DE,
      })
      const { status } = await api.post(
        "/admin/translations/batch",
        { update: [{ id: found.id, translations }] },
        admin
      )
      expect(status).toBe(200)
    }

    beforeEach(async () => {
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
        supported_locales: [{ locale_code: DE }, { locale_code: FR }],
      })
    })

    describe("the id of a question", () => {
      it("comes from the server, and stays when the question moves", async () => {
        const german = inGerman({ question: { value: "A auf Deutsch?" } })
        const entry = await create(
          faq([question("A?", german), question("B?")]),
          faq([question("C?")])
        )
        const [first, second] = entry.draft.blocks
        const [a, b] = questionsOf(entry)
        const [c] = questionsOf(entry, 1)
        expect(first.id).toMatch(/^sffaq_/)
        expect(a).toEqual({
          id: expect.stringMatching(/^sffaqitem_/),
          fields: { question: "A?", answer: "A? Yes." },
          translations: {
            [DE]: { question: { value: "A auf Deutsch?", original: "A?" } },
          },
        })
        expect(new Set(idsOf([a, b, c])).size).toBe(3)

        // Down, and into another block.
        const saved = await save(
          entry.id,
          1,
          withQuestions(first, [b]),
          withQuestions(second, [question("New?"), c, a])
        )
        expect(questionsOf(saved)).toEqual([b])
        const [added, ...others] = questionsOf(saved, 1)
        expect(others).toEqual([c, a])
        expect(added.id).toMatch(/^sffaqitem_/)
        expect(idsOf([a, b, c])).not.toContain(added.id)
      })

      it("comes back with a removal that is undone", async () => {
        const entry = await create(faq([question("A?"), question("B?")]))
        const [block] = entry.draft.blocks
        const [a] = questionsOf(entry)
        await save(entry.id, 1, withQuestions(block, [a]))
        const undone = await save(entry.id, 2, block)
        expect(undone.draft.blocks).toEqual([block])

        // Also with its block.
        await save(entry.id, 3)
        const again = await save(entry.id, 4, block)
        expect(again.draft.blocks).toEqual([block])
      })

      it("is refused with another prefix, twice or in a new page", async () => {
        const entry = await create(faq([question("A?"), question("B?")]))
        const [block] = entry.draft.blocks
        const [a, b] = questionsOf(entry)
        const list = `blocks.${block.id}.fields.questions`
        const refusal = async (...questions: object[]) =>
          problems(
            await post(
              `/${entry.id}`,
              draft(1, withQuestions(block, questions))
            )
          )

        expect(
          await refusal(
            a,
            { ...b, id: "sffaq_1" },
            { ...b, id: "sffaqitem" },
            { ...b, id: "sfhero_1" }
          )
        ).toEqual([
          `${list}.1.id invalid_id`,
          `${list}.2.id invalid_id`,
          `${list}.3.id invalid_id`,
        ])
        expect(await refusal(a, b, { ...b, fields: {} })).toEqual([
          `${list}.${b.id}.id duplicate_id`,
        ])
        // The block's id is one of a question here, and a question's of a block.
        expect(
          problems(
            await post(
              `/${entry.id}`,
              draft(1, { ...faq([{ id: block.id }]), id: a.id })
            )
          )
        ).toEqual([
          "blocks.0.id invalid_id",
          "blocks.0.fields.questions.0.id invalid_id",
        ])
        expect(
          problems(
            await post("", { type: "page", blocks: [faq([question("C?"), a])] })
          )
        ).toEqual(["blocks.0.fields.questions.1.id invalid_id"])
        expect(await get(entry.id)).toEqual(entry)
      })

      it("is refused when it is one of another page, also of an old version", async () => {
        const other = await create(faq([question("A?")]))
        const [taken] = questionsOf(other)
        await publish(other.id)
        await save(other.id, 1)

        const entry = await change("", {
          type: "page",
          title: "Mine",
          blocks: [faq([question("B?")])],
        })
        const [block] = entry.draft.blocks
        const answer = await post(
          `/${entry.id}`,
          draft(1, withQuestions(block, [question("New?"), taken]))
        )
        expect(problems(answer)).toEqual([
          `blocks.${block.id}.fields.questions.${taken.id}.id duplicate_id`,
        ])
        // In a block without an id, which its position stands for.
        expect(
          problems(await post(`/${entry.id}`, draft(1, faq([taken]))))
        ).toEqual([
          `blocks.0.fields.questions.${taken.id}.id duplicate_id`,
        ])
        expect(await get(entry.id)).toEqual(entry)
      })
    })

    describe("a publish", () => {
      it("adds, moves, changes and removes questions", async () => {
        const entry = await create(
          faq([question("A?"), question("B?"), question("C?")]),
          faq([question("D?")])
        )
        const [first, second] = entry.draft.blocks
        const [a, b, c] = questionsOf(entry)
        const [d] = questionsOf(entry, 1)
        expect(await rows()).toEqual([])
        await publish(entry.id)

        const live = (...items: Row[]) =>
          items.map(({ id, fields }) => ({ id, fields }))
        expect(await visit()).toEqual([
          {
            id: first.id,
            type: "faq",
            fields: { heading: "Questions", questions: live(a, b, c) },
          },
          {
            id: second.id,
            type: "faq",
            fields: { heading: "Questions", questions: live(d) },
          },
        ])
        const itsRows = async (blockId: string) =>
          (await rows())
            .filter(({ block_id }) => block_id === blockId)
            .map(({ id, entry_id, rank }) => ({ id, entry_id, rank }))
        expect(await itsRows(first.id)).toEqual(
          [a, b, c].map(({ id }, rank) => ({ id, entry_id: entry.id, rank }))
        )

        // B is removed, and A goes to the other block.
        const changed = { ...c, fields: { question: "C!", answer: "No.\nNo." } }
        const saved = await save(
          entry.id,
          1,
          withQuestions(first, [changed, question("New?")]),
          withQuestions(second, [d, a])
        )
        expect((await visit())[0].fields.questions).toEqual(live(a, b, c))
        await publish(entry.id, 2)
        const [, added] = questionsOf(saved)
        const [now, other] = await visit()
        expect(now.fields.questions).toEqual(live(changed, added))
        expect(other.fields.questions).toEqual(live(d, a))
        expect(idsOf(await rows()).sort()).toEqual(
          idsOf([changed, added, d, a]).sort()
        )
      })

      it("puts the questions back when a later step fails", async () => {
        const german = inGerman({ question: { value: "A auf Deutsch?" } })
        const entry = await create(
          faq([question("A?", german), question("B?"), question("C?")])
        )
        const [block] = entry.draft.blocks
        const [a, , c] = questionsOf(entry)
        await publish(entry.id)
        const live = async () => ({
          original: await visit(),
          german: await visit(`?locale=${DE}`),
          rows: (await rows()).map(({ updated_at: _time, ...row }) => row),
          texts: await inMedusa(a.id),
        })
        const before = await live()
        expect(before.rows).toHaveLength(3)

        const other = {
          fields: { question: "Aa?", answer: "Yes." },
          ...inGerman({ question: { value: "Anders?" } }),
        }
        await save(
          entry.id,
          1,
          withQuestions(block, [c, question("New?"), { id: a.id, ...other }])
        )
        await expect(
          failingPublishWorkflow(getContainer()).run({
            input: { id: entry.id, revision: 2, user_id: null },
          })
        ).rejects.toMatchObject({ message: "A later step" })
        expect(await live()).toEqual(before)

        // Without the failure, it is what a storefront gets.
        await publish(entry.id, (await get(entry.id)).draft.revision)
        const texts = ({ fields }: Row) =>
          fields.questions.map(({ fields }: Row) => fields.question)
        expect(texts((await visit())[0])).toEqual(["C?", "New?", "Aa?"])
        expect(texts((await visit(`?locale=${DE}`))[0])).toEqual([
          "C?",
          "New?",
          "Anders?",
        ])
      })

      it("needs a question, and both texts of each", async () => {
        const entry = await create(
          faq([]),
          faq([
            question("A?"),
            { fields: { question: "B?", answer: " " } },
            {},
          ])
        )
        const [empty, block] = entry.draft.blocks
        const [, b, c] = questionsOf(entry, 1)
        const answer = await post(`/${entry.id}/publish`, { revision: 1 })
        const path = `blocks.${block.id}.fields.questions`
        expect(problems(answer)).toEqual([
          `blocks.${empty.id}.fields.questions required`,
          `${path}.${b.id}.fields.answer required`,
          `${path}.${c.id}.fields.question required`,
          `${path}.${c.id}.fields.answer required`,
        ])
        expect((await get(entry.id)).status).toBe("draft")
        expect(await rows()).toEqual([])
      })
    })

    it("refuses more than 100 questions, and a list in a question", async () => {
      expect(
        problems(await post("", { type: "page", blocks: [faq(Array(101).fill({}))] }))
      ).toEqual(["blocks.0.fields.questions too_many_items"])
      expect(
        problems(
          await post("", {
            type: "page",
            blocks: [faq([{ fields: { questions: [] } }])],
          })
        )
      ).toEqual([
        "blocks.0.fields.questions.0.fields.questions unknown_field",
      ])
      const { draft } = await create(faq(Array(100).fill({})))
      expect(draft.blocks[0].fields.questions).toHaveLength(100)
    })

    describe("in a language", () => {
      it("each text of a question falls back to its original", async () => {
        const entry = await create(
          faq(
            [
              question(
                "A?",
                inGerman({
                  question: { value: "A auf Deutsch?" },
                  answer: { value: "Ja." },
                })
              ),
              question("B?", inGerman({ answer: { value: "Nein." } })),
              question("C?"),
            ],
            inGerman({ heading: { value: "Fragen" } })
          ),
          faq([question("D?")], { locales: ["original"] })
        )
        await publish(entry.id)

        const [a, b, c] = questionsOf(entry)
        const german = await visit(`?locale=${DE}`)
        // An item is shown wherever its block is.
        expect(german).toEqual([
          {
            id: entry.draft.blocks[0].id,
            type: "faq",
            fields: {
              heading: "Fragen",
              questions: [
                {
                  id: a.id,
                  fields: { question: "A auf Deutsch?", answer: "Ja." },
                },
                { id: b.id, fields: { question: "B?", answer: "Nein." } },
                { id: c.id, fields: c.fields },
              ],
            },
          },
        ])
        expect((await visit(`?locale=${FR}`))[0].fields.questions[0]).toEqual({
          id: a.id,
          fields: a.fields,
        })
        expect(await visit()).toHaveLength(2)
      })

      it("missing and outdated texts of questions are counted", async () => {
        await create(
          faq([
            question(
              "A?",
              inGerman({
                question: { value: "A auf Deutsch?" },
                answer: { value: "Ja.", original: "Of course." },
              })
            ),
            question("B?"),
            { fields: { question: "C?", answer: "" } },
          ]),
          faq([question("D?")], { locales: [FR] })
        )
        const { data } = await api.get(ENTRIES, admin)
        const counts = { is_enabled: true, total: 7, missing: 5, outdated: 1 }
        // The title and the heading, and the 5 texts of the questions.
        expect(data.entries[0].translation_status).toEqual([
          { locale: DE, ...counts },
          { locale: FR, ...counts, total: 10, missing: 10, outdated: 0 },
        ])
      })

      it("a language that the store does not have is told at the question", async () => {
        const { status, data } = await post("", {
          type: "page",
          blocks: [
            faq([
              question("A?"),
              question("B?", inGerman({ answer: { value: "Jā." } }, "lv")),
            ]),
          ],
        })
        expect(status).toBe(200)
        const [block] = data.entry.draft.blocks
        const [, b] = block.fields.questions
        expect(data.warnings).toMatchObject([
          {
            path: `blocks.${block.id}.fields.questions.${b.id}.translations.lv`,
            code: "unknown_locale",
          },
        ])
      })
    })

    describe("a question that was edited in Medusa", () => {
      let entry: Row
      let block: Row
      let a: Row
      let b: Row
      const path = (id: string, name: string) =>
        `blocks.${block.id}.fields.questions.${id}.translations.${DE}.${name}`

      beforeEach(async () => {
        entry = await create(
          faq([
            question(
              "A?",
              inGerman({
                question: { value: "A auf Deutsch?" },
                answer: { value: "Ja." },
              })
            ),
            question("B?", inGerman({ question: { value: "B auf Deutsch?" } })),
          ])
        )
        block = entry.draft.blocks[0]
        ;[a, b] = questionsOf(entry)
        await publish(entry.id)
        await edit(a.id, { question: "Wirklich A?", answer: "Doch." })
      })

      it("is listed, stops a publish, and is settled both ways", async () => {
        const { medusa_edits } = await get(entry.id)
        expect(medusa_edits).toHaveLength(2)
        expect(medusa_edits).toEqual(
          expect.arrayContaining([
            {
              path: path(a.id, "question"),
              locale: DE,
              published: "A auf Deutsch?",
              medusa: "Wirklich A?",
            },
            {
              path: path(a.id, "answer"),
              locale: DE,
              published: "Ja.",
              medusa: "Doch.",
            },
          ])
        )
        const refused = await post(`/${entry.id}/publish`, { revision: 1 })
        expect(problems(refused).sort()).toEqual([
          `${path(a.id, "answer")} changed_in_medusa`,
          `${path(a.id, "question")} changed_in_medusa`,
        ])
        expect(await inMedusa(a.id)).toMatchObject({ answer: "Doch." })

        const settled = inGerman({
          question: { value: "Wirklich A?" },
          answer: { value: "Ja.", replaces: "Doch." },
        })
        await save(
          entry.id,
          1,
          withQuestions(block, [b, { ...a, ...settled }])
        )
        const published = await publish(entry.id, 2)
        expect(published.medusa_edits).toEqual([])
        expect(await inMedusa(a.id)).toMatchObject({
          question: "Wirklich A?",
          answer: "Ja.",
        })
        // It is used up.
        expect(questionsOf(published)[1].translations[DE].answer).toEqual({
          value: "Ja.",
          original: "A? Yes.",
        })
        expect(
          (await visit(`?locale=${DE}`))[0].fields.questions[1].fields
        ).toEqual({ question: "Wirklich A?", answer: "Ja." })
      })

      it("takes its texts along when it is removed", async () => {
        const saved = await save(entry.id, 1, withQuestions(block, [b]))
        // It is live until the next publish.
        expect(saved.medusa_edits).toHaveLength(2)
        const published = await publish(entry.id, 2)
        expect(published.medusa_edits).toEqual([])
        expect(await inMedusa(a.id)).toBeUndefined()
        expect(await inMedusa(b.id)).toMatchObject({
          question: "B auf Deutsch?",
        })
      })
    })

    describe("a page with questions", () => {
      const german = inGerman({ question: { value: "A auf Deutsch?" } })

      it("is duplicated with new ids", async () => {
        const entry = await create(faq([question("A?", german), question("B?")]))
        const copy = await change(`/${entry.id}/duplicate`)
        const originals = questionsOf(entry)
        const copies = questionsOf(copy)
        const withoutId = ({ id: _id, ...item }: Row) => item
        expect(copies.map(withoutId)).toEqual(originals.map(withoutId))
        for (const id of idsOf(copies)) {
          expect(id).toMatch(/^sffaqitem_/)
          expect(idsOf(originals)).not.toContain(id)
        }

        // Both can be live.
        await publish(entry.id)
        await publish(copy.id)
        expect(await rows()).toHaveLength(4)
      })

      it("gets the questions of a restored version back, with their ids", async () => {
        const entry = await create(faq([question("A?", german), question("B?")]))
        const [block] = entry.draft.blocks
        const [a, b] = questionsOf(entry)
        await publish(entry.id)
        await save(
          entry.id,
          1,
          withQuestions(block, [{ ...b, fields: { question: "Bb?", answer: "" } }])
        )
        const restored = await change(`/${entry.id}/versions/1/restore`, {
          revision: 2,
        })
        expect(questionsOf(restored)).toEqual([a, b])
        await publish(entry.id, 3)
        expect(idsOf((await visit())[0].fields.questions)).toEqual(idsOf([a, b]))
      })

      it.each([
        ["unpublished", async (id: string) => await change(`/${id}/unpublish`)],
        [
          "deleted",
          async (id: string) => {
            const { status } = await api.delete(`${ENTRIES}/${id}`, admin)
            expect(status).toBe(200)
          },
        ],
      ])("leaves no row and no text when it is %s", async (_name, act) => {
        const entry = await create(faq([question("A?", german), question("B?")]))
        const [a] = questionsOf(entry)
        await publish(entry.id)
        expect(await rows()).toHaveLength(2)
        expect(await inMedusa(a.id)).toMatchObject({
          question: "A auf Deutsch?",
        })

        await act(entry.id)

        expect(await rows()).toEqual([])
        expect(await inMedusa(a.id)).toBeUndefined()
      })

      it("shows the questions of the draft in the preview", async () => {
        const entry = await create(faq([question("A?", german), question("B?")]))
        await publish(entry.id)
        const [block] = entry.draft.blocks
        const [a, b] = questionsOf(entry)
        await save(
          entry.id,
          1,
          withQuestions(block, [
            { ...b, ...inGerman({ answer: { value: "Ja, B." } }) },
            { ...a, fields: { ...a.fields, answer: "" } },
          ])
        )
        const { data } = await api.post(
          `${ENTRIES}/${entry.id}/preview-token`,
          undefined,
          admin
        )
        const preview = async (query = "") =>
          (
            await api.get(`/store/content/preview/${entry.id}${query}`, {
              headers: {
                ...storefront.headers,
                "x-storefront-studio-preview-token": data.token,
              },
            })
          ).data.entry.blocks[0].fields.questions

        expect(await preview()).toEqual([
          { id: b.id, fields: b.fields },
          { id: a.id, fields: { question: "A?", answer: "" } },
        ])
        expect(await preview(`?locale=${DE}`)).toEqual([
          { id: b.id, fields: { question: "B?", answer: "Ja, B." } },
          { id: a.id, fields: { question: "A auf Deutsch?", answer: "" } },
        ])
      })
    })
  },
})
