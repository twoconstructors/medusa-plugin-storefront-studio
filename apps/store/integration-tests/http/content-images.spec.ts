import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  type StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import {
  storefrontStudioCreateEntryWorkflow,
  storefrontStudioSaveImageWorkflow,
  storefrontStudioUploadImageWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const URL = "/admin/content/images"
const MAX_SIZE = 20 * 1024 * 1024

/** Where Medusa's local file storage puts files. */
const FOLDER = join(process.cwd(), "static")

/** What happens between a change and the later step that fails. */
let meanwhile: () => Promise<unknown> = async () => undefined

const failStep = createStep(
  "test-fail-images",
  async (): Promise<StepResponse<null>> => {
    await meanwhile()
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A later step")
  }
)

const failingUploadWorkflow = createWorkflow(
  "failing-image-upload",
  function (input: { name: string; content: string; user_id: string | null }) {
    const uploaded = storefrontStudioUploadImageWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(uploaded)
  }
)

const failingSaveWorkflow = createWorkflow(
  "failing-image-save",
  function (input: {
    id: string
    name?: string
    alt?: string
    translations?: Record<string, string>
  }) {
    const saved = storefrontStudioSaveImageWorkflow.runAsStep({ input })
    failStep()
    return new WorkflowResponse(saved)
  }
)

const base64 = (text: string) => Buffer.from(text, "base64")

const PNG = base64(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
/** 300 by 200 pixels. */
const JPG = Buffer.from(
  [
    "ffd8",
    "ffc0001108",
    "00c8012c",
    "03012200021101031101",
    "ffda000c03010002110311003f00",
    "12ff0034",
    "ffd9",
  ].join(""),
  "hex"
)
const GIF = base64("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
const WEBP = base64(
  "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"
)
const svg = (inner: string, size = "") =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 24 12">${inner}</svg>`
  )
const SVG = svg('<path d="M0 0h24v12H0z"/>')

/** A PNG with a comment that brings it to this size in bytes. */
function pngOf(size: number): Buffer {
  const header = 33
  const comment = Buffer.alloc(size - PNG.length)
  comment.writeUInt32BE(comment.length - 12, 0)
  comment.write("tEXt", 4, "latin1")
  return Buffer.concat([
    PNG.subarray(0, header),
    comment,
    PNG.subarray(header),
  ])
}

medusaIntegrationTestRunner({
  testSuite: ({ api, dbConnection, getContainer }) => {
    type Row = Record<string, any>
    let admin: { headers: Record<string, string> }
    /** The files from before a test. */
    let filesBefore: string[]

    const medusa = () => getContainer().resolve(Modules.TRANSLATION)
    const files = () => getContainer().resolve(Modules.FILE)
    const logger = () =>
      getContainer().resolve(ContainerRegistrationKeys.LOGGER)

    /** The answer to a request, also when it is an error. */
    const get = async (path = "", params: Record<string, unknown> = {}) =>
      await api
        .get(`${URL}${path}`, { ...admin, params })
        .catch(({ response }) => response)
    const post = async (path: string, body: unknown, headers: object = {}) =>
      await api
        .post(`${URL}${path}`, body, {
          headers: { ...admin.headers, ...headers },
        })
        .catch(({ response }) => response)
    const remove = async (id: string) =>
      await api
        .delete(`${URL}/${id}`, admin)
        .catch(({ response }) => response)

    const send = async (
      parts: { file?: Buffer | string; name?: string; field?: string }[]
    ) => {
      const form = new FormData()
      for (const { file = PNG, name = "photo.png", field = "file" } of parts) {
        if (typeof file === "string") {
          form.append(field, file)
        } else {
          form.append(field, new Blob([new Uint8Array(file)]), name)
        }
      }
      return await post("", form)
    }
    const upload = async (file: Buffer = PNG, name = "photo.png") => {
      const { status, data } = await send([{ file, name }])
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return data.image as Row
    }
    const save = async (id: string, body: object) => {
      const { status, data } = await post(`/${id}`, body)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return data.image as Row
    }
    const read = async (id: string) => {
      const { status, data } = await get(`/${id}`)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return data.image as Row
    }

    const rows = async (): Promise<Row[]> =>
      (await dbConnection.raw("select * from storefront_studio_image")).rows
    const fileIdOf = async (id: string): Promise<string> =>
      (await rows()).find((row) => row.id === id)!.file_id

    /** The files that were stored since the test started and are still there. */
    const newFiles = async () => {
      const all: string[] = await readdir(FOLDER).catch(() => [])
      return all.filter((name) => !filesBefore.includes(name))
    }

    /** Every alt text in Medusa, also an empty one, by image and language. */
    const stored = async () => {
      const { rows: found } = await dbConnection.raw(
        `select reference_id, locale_code, translations from translation
         where reference = 'storefront_studio_image' and deleted_at is null
         order by reference_id, locale_code`
      )
      return found.map((row: Row) => [
        row.reference_id,
        row.locale_code,
        row.translations.alt,
      ])
    }

    const setStoreLocales = async (...codes: string[]) => {
      const stores = getContainer().resolve(Modules.STORE)
      const [{ id }] = await stores.listStores()
      await stores.updateStores(id, {
        supported_locales: codes.map((locale_code) => ({ locale_code })),
      })
    }

    /** Lets the database refuse a change to an image, at once or on commit. */
    const refusing = async (
      change: "insert" | "delete" | "update",
      run: () => Promise<unknown>
    ) => {
      await dbConnection.raw(
        `create function test_refuse() returns trigger language plpgsql as
         $$ begin raise exception 'Refused'; end $$`
      )
      await dbConnection.raw(
        `create constraint trigger test_refuse
         after ${change} on storefront_studio_image
         deferrable initially deferred
         for each row execute function test_refuse()`
      )
      try {
        await run()
      } finally {
        await dbConnection.raw("drop function test_refuse cascade")
      }
    }

    /** Lets Medusa fail when it changes a translation, after it added others. */
    const failingMedusa = () => {
      const update = medusa().updateTranslations.bind(medusa())
      let failed = false
      return jest
        .spyOn(medusa(), "updateTranslations")
        .mockImplementation(async (data: any) => {
          if (!failed && data[0].translations) {
            failed = true
            throw new Error("Medusa failed")
          }
          return await (update as any)(data)
        })
    }

    /**
     * Lets Medusa fail when it sends an event about an image, which it does after
     * the commit. Returns the images that the table had each time.
     */
    const failingEvents = (times = Infinity) => {
      const bus = getContainer().resolve(Modules.EVENT_BUS)
      const emit = bus.emit.bind(bus)
      const committed: Row[][] = []
      jest.spyOn(bus, "emit").mockImplementation(async (...args: any[]) => {
        const isOurs = [args[0]]
          .flat()
          .some(({ name }) => name.includes("storefront-studio-image"))
        if (isOurs && committed.length < times) {
          committed.push(await rows())
          throw new Error("Events failed")
        }
        return await (emit as any)(...args)
      })
      return committed
    }

    const logged = () =>
      jest
        .spyOn(logger(), "error")
        .mockImplementation(() => undefined as never)

    beforeEach(async () => {
      meanwhile = async () => undefined
      filesBefore = await readdir(FOLDER).catch(() => [])
      const email = "anna@example.com"
      const password = "supersecret"
      const { authIdentity } = await getContainer()
        .resolve(Modules.AUTH)
        .register("emailpass", { body: { email, password } })
      await createUserAccountWorkflow(getContainer()).run({
        input: {
          authIdentityId: authIdentity!.id,
          userData: { email, first_name: "Anna" },
        },
      })
      const { data } = await api.post("/auth/user/emailpass", {
        email,
        password,
      })
      admin = { headers: { authorization: `Bearer ${data.token}` } }
      // The language of the original is `en-US`.
      await setStoreLocales("fr-FR", "de-DE", "en-US")
    })

    afterEach(async () => {
      jest.restoreAllMocks()
      for (const name of await newFiles()) {
        await rm(join(FOLDER, name))
      }
      const all: string[] = await readdir(FOLDER).catch(() => [])
      if (all.length === 0) {
        await rm(FOLDER, { recursive: true, force: true })
      }
    })

    describe("an upload", () => {
      it.each([
        ["png", PNG, "image/png", 1, 1],
        ["jpg", JPG, "image/jpeg", 300, 200],
        ["gif", GIF, "image/gif", 1, 1],
        ["webp", WEBP, "image/webp", 1, 1],
        ["svg", SVG, "image/svg+xml", null, null],
        [
          "svg",
          svg('<path d="M0 0h24v12H0z"/>', ' width="48"'),
          "image/svg+xml",
          48,
          24,
        ],
      ])("stores a %s as it was sent", async (ext, file, type, width, height) => {
        const image = await upload(file, `Photo.${ext}`)

        expect(image).toEqual({
          id: expect.stringMatching(/^sfimage_/),
          url: expect.stringMatching(new RegExp(`^http.*\\.${ext}$`)),
          name: `Photo.${ext}`,
          type,
          size: file.length,
          width,
          height,
          alt: "",
          usage_count: 0,
          created_at: expect.any(String),
          created_by: { id: expect.any(String), name: "Anna" },
          used_in: [],
          earlier_versions: [],
          translations: { "de-DE": "", "fr-FR": "" },
        })
        const fileId = await fileIdOf(image.id)
        expect(await files().getAsBuffer(fileId)).toEqual(file)
        expect(await newFiles()).toEqual([fileId])
        expect(image.url).toContain(fileId)
        expect(await read(image.id)).toEqual(image)
      })

      it("tells the type from the bytes, and names the stored file itself", async () => {
        for (const [sent, name] of [
          ["photo.exe", "photo.exe"],
          ["photo.svg", "photo.svg"],
          ["../../secret/photo.png", "photo.png"],
          ["C:\\Users\\anna\\photo.png", "photo.png"],
          ["Ēdienkarte – 夏 😀.png", "Ēdienkarte – 夏 😀.png"],
          ['a "quoted" name.png', 'a "quoted" name.png'],
          ["cafe\u0301.png", "caf\u00e9.png"],
          ["photo", "photo"],
        ]) {
          const image = await upload(PNG, sent)
          expect({ sent, name: image.name }).toEqual({ sent, name })
          expect(image.type).toBe("image/png")
          expect(await fileIdOf(image.id)).toMatch(/^\d+-[0-9a-f-]{36}\.png$/)
        }
      })

      it("gives equal files that arrive together a file each", async () => {
        const images = await Promise.all(
          Array.from({ length: 8 }, async () => await upload())
        )

        expect(new Set(images.map(({ url }) => url)).size).toBe(8)
        expect(await newFiles()).toHaveLength(8)
      })

      it("accepts a file of exactly 20 MB", async () => {
        const image = await upload(pngOf(MAX_SIZE))

        expect(image.size).toBe(MAX_SIZE)
        const [name] = await newFiles()
        expect((await files().getAsBuffer(name)).length).toBe(MAX_SIZE)
      })

      it.each([
        ["one that is too large", pngOf(MAX_SIZE + 1), "image_too_large"],
        ["a text", Buffer.from("photo"), "unsupported_image"],
        ["an empty one", Buffer.alloc(0), "unsupported_image"],
        ["one that is cut off", PNG.subarray(0, 50), "unsupported_image"],
        [
          "an SVG with a script",
          svg("<script>alert(1)</script>"),
          "unsafe_svg",
        ],
      ])("refuses %s, and keeps nothing of it", async (_, file, code) => {
        const { status, data } = await send([{ file }])

        expect(status).toBe(400)
        expect(data).toEqual({
          type: "invalid_data",
          code,
          message: expect.any(String),
        })
        expect(await newFiles()).toEqual([])
        expect(await rows()).toEqual([])
      })

      it("refuses a request without exactly one file in `file`", async () => {
        const multipart = (body: string, type = "; boundary=x") =>
          post("", Buffer.from(body), {
            "content-type": `multipart/form-data${type}`,
          })
        const part = 'form-data; name="file"; filename="photo.png"'

        for (const request of [
          () => send([]),
          () => send([{}, {}]),
          () => send([{ field: "photo" }]),
          () => send([{}, { field: "photo" }]),
          () => send([{}, { field: "alt", file: "A photo" }]),
          () => send([{ file: "photo" }]),
          () => post("", { file: "photo" }),
          () => post("", PNG, { "content-type": "image/png" }),
          // Not in the form that they claim, or not whole.
          () => multipart("photo"),
          () => multipart("photo", ""),
          () =>
            multipart(`--x\r\ncontent-disposition: ${part}\r\n\r\nabc`),
        ]) {
          const { status, data } = await request()
          expect({ request: String(request), status, data }).toEqual({
            request: String(request),
            status: 400,
            data: {
              type: "invalid_data",
              message: expect.stringContaining("`file`"),
            },
          })
        }
        expect(await newFiles()).toEqual([])
        expect(await rows()).toEqual([])
      })

      it("deletes the file again when the image cannot be added", async () => {
        const created = jest.spyOn(files(), "createFiles")
        await refusing("insert", async () => {
          expect((await send([{}])).status).toBe(500)
        })

        expect(created).toHaveBeenCalledTimes(1)
        expect(await newFiles()).toEqual([])
        expect(await rows()).toEqual([])
      })

      it("leaves nothing when Medusa fails after the image was added", async () => {
        const committed = failingEvents()

        expect((await send([{}])).status).toBe(500)

        // It was there when the upload failed, and gone after the undo.
        expect(committed.map((images) => images.length)).toEqual([1, 0])
        expect(await rows()).toEqual([])
        expect(await newFiles()).toEqual([])
      })

      it("keeps the file of an image that cannot be removed again", async () => {
        const error = logged()
        failingEvents(1)
        await refusing("delete", async () => {
          expect((await send([{}])).status).toBe(500)
        })

        const [image, ...others] = await rows()
        expect(others).toEqual([])
        expect(await newFiles()).toEqual([image.file_id])
        expect(error).toHaveBeenCalledWith(
          expect.stringContaining(image.file_id)
        )
      })

      it("adds nothing when the file cannot be stored", async () => {
        jest
          .spyOn(files(), "createFiles")
          .mockRejectedValue(new Error("Storage failed"))

        expect((await send([{}])).status).toBe(500)
        expect(await rows()).toEqual([])
      })

      it("is undone when a later step of a workflow fails", async () => {
        await expect(
          failingUploadWorkflow(getContainer()).run({
            input: {
              name: "photo.png",
              content: PNG.toString("base64"),
              user_id: null,
            },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        expect(await newFiles()).toEqual([])
        expect(await rows()).toEqual([])
      })

      it("is not undone when a page uses the image already", async () => {
        const warn = jest
          .spyOn(logger(), "warn")
          .mockImplementation(() => undefined as never)
        meanwhile = async () => {
          const [{ id }] = await rows()
          await storefrontStudioCreateEntryWorkflow(getContainer()).run({
            input: {
              type: "page",
              content: { fields: { seo_image: id } },
              user_id: null,
            },
          })
        }

        await expect(
          failingUploadWorkflow(getContainer()).run({
            input: {
              name: "photo.png",
              content: PNG.toString("base64"),
              user_id: null,
            },
          })
        ).rejects.toMatchObject({ message: "A later step" })

        const [image] = await rows()
        expect(await newFiles()).toEqual([image.file_id])
        expect(warn).toHaveBeenCalledWith(expect.stringContaining(image.id))
      })

      it("is checked in the workflow too, which other code can run", async () => {
        for (const [content, code] of [
          [pngOf(MAX_SIZE + 1), "image_too_large"],
          [Buffer.from("photo"), "unsupported_image"],
        ] as const) {
          await expect(
            storefrontStudioUploadImageWorkflow(getContainer()).run({
              input: {
                name: "photo.png",
                content: content.toString("base64"),
                user_id: null,
              },
            })
          ).rejects.toMatchObject({ code })
        }
        const { result } = await storefrontStudioUploadImageWorkflow(
          getContainer()
        ).run({
          input: { name: "", content: GIF.toString("base64"), user_id: null },
        })
        expect(result.image).toMatchObject({
          name: "image.gif",
          created_by: null,
        })
      })

      it("stores the bytes that were checked, however the base64 is written", async () => {
        const content = PNG.toString("base64")
        for (const written of [
          content.replace(/.{20}/g, "$&\r\n"),
          content.replace(/=+$/, ""),
          PNG.toString("base64url"),
        ]) {
          expect(written).not.toBe(content)
          const { result } = await storefrontStudioUploadImageWorkflow(
            getContainer()
          ).run({
            input: { name: "photo.png", content: written, user_id: null },
          })
          const fileId = await fileIdOf(result.image.id)
          expect(await files().getAsBuffer(fileId)).toEqual(PNG)
        }
      })
    })

    describe("the list", () => {
      const list = async (params: Record<string, unknown> = {}) => {
        const { status, data } = await get("", params)
        expect({ status, message: data.message }).toEqual({ status: 200 })
        return data
      }
      /** The names in the answer, with the number of images on all pages. */
      const names = async (params: Record<string, unknown> = {}) => {
        const { count, images } = await list(params)
        return [count, images.map(({ name }: Row) => name)]
      }

      /** Each is a day older than the one after it. */
      const uploadAll = async () => {
        for (const [name, file, day] of [
          ["banana.png", PNG, "01"],
          ["Cherry 100%.gif", GIF, "02"],
          ["apple.svg", SVG, "03"],
          ["Bananas.png", PNG, "04"],
        ] as const) {
          const { id } = await upload(file, name)
          await dbConnection.raw(
            "update storefront_studio_image set created_at = ? where id = ?",
            [`2026-01-${day}T10:00:00Z`, id]
          )
        }
      }

      it("has the last uploaded first, without what only one read alone has", async () => {
        const listed = ({
          translations: _translations,
          used_in: _used,
          earlier_versions: _earlier,
          ...image
        }: Row) => image
        const first = await upload(PNG, "first.png")
        const second = await upload(GIF, "second.gif")

        expect(await list()).toEqual({
          images: [listed(second), listed(first)],
          count: 2,
          offset: 0,
          limit: 20,
        })
      })

      it("finds images by name, type and date", async () => {
        await uploadAll()

        for (const [params, found] of [
          [{ q: "BAN" }, ["banana.png", "Bananas.png"]],
          [{ q: "100%" }, ["Cherry 100%.gif"]],
          [{ q: "_" }, []],
          [{ type: "image/gif" }, ["Cherry 100%.gif"]],
          [{ type: "image/webp" }, []],
          [
            { type: ["image/gif", "image/svg+xml"] },
            ["apple.svg", "Cherry 100%.gif"],
          ],
          [
            { created_at: { $gte: "2026-01-03T10:00:00Z" } },
            ["apple.svg", "Bananas.png"],
          ],
          [{ created_at: { $lt: "2026-01-02" } }, ["banana.png"]],
          [
            {
              q: "banana",
              type: "image/png",
              created_at: { $gt: "2026-01-01T10:00:00Z" },
            },
            ["Bananas.png"],
          ],
        ] as [object, string[]][]) {
          expect([params, await names({ ...params, order: "name" })]).toEqual([
            params,
            [found.length, found],
          ])
        }
      })

      it("finds a name whichever way its accents were typed", async () => {
        await upload(PNG, "cafe\u0301.png")

        expect(await names({ q: "f\u00e9" })).toEqual([1, ["caf\u00e9.png"]])
        expect(await names({ q: "fe\u0301" })).toEqual([1, ["caf\u00e9.png"]])
      })

      it("sorts, and counts what is on all pages", async () => {
        await uploadAll()
        // Capitals and small letters are the same.
        const byName = [
          "apple.svg",
          "banana.png",
          "Bananas.png",
          "Cherry 100%.gif",
        ]
        const byDate = [
          "banana.png",
          "Cherry 100%.gif",
          "apple.svg",
          "Bananas.png",
        ]

        for (const [column, sorted] of [
          ["name", byName],
          ["created_at", byDate],
        ] as const) {
          expect(await names({ order: column })).toEqual([4, sorted])
          expect(await names({ order: `-${column}` })).toEqual([
            4,
            [...sorted].reverse(),
          ])
        }
        const page = { order: "created_at", limit: 1 }
        expect(await names({ ...page, offset: 1 })).toEqual([4, [byDate[1]]])
        expect(await names({ ...page, offset: 1, q: "banana" })).toEqual([
          2,
          ["Bananas.png"],
        ])
        expect(await names({ ...page, offset: 9 })).toEqual([4, []])
      })

      it("keeps equal images in one order over two pages", async () => {
        const ids: string[] = []
        for (let index = 0; index < 6; index++) {
          ids.push((await upload(PNG, index % 2 ? "Same" : "same")).id)
        }
        await dbConnection.raw(
          "update storefront_studio_image set created_at = '2026-01-01'"
        )

        for (const order of ["name", "-name", "created_at", "-created_at"]) {
          const pageOf = async (offset: number) =>
            (await list({ order, limit: 3, offset })).images.map(
              ({ id }: Row) => id
            )
          const pages = [...(await pageOf(0)), ...(await pageOf(3))]
          expect([...pages].sort()).toEqual([...ids].sort())
        }
      })

      it("refuses what it does not know", async () => {
        for (const params of [
          { type: "image/bmp" },
          { type: ["image/png", "png"] },
          { type: "" },
          { order: "size" },
          { order: ["name", "created_at"] },
          { created_at: "2026-01-01" },
          { created_at: { $gte: "yesterday" } },
          { created_at: { $ne: "2026-01-01" } },
          { q: "\0" },
          { limit: 0 },
          { limit: 101 },
          { offset: -1 },
          { used: true },
        ]) {
          const { status, data } = await get("", params)
          expect({ params, status, type: data.type }).toEqual({
            params,
            status: 400,
            type: "invalid_data",
          })
        }
      })
    })

    describe("a save", () => {
      it("changes only what it names", async () => {
        const image = await upload()
        const { id } = image

        const renamed = { ...image, name: "Linen.png" }
        expect(await save(id, { name: " Linen.png " })).toEqual(renamed)
        const described = { ...renamed, alt: "Linen" }
        expect(await save(id, { alt: "Linen" })).toEqual(described)
        const german = {
          ...described,
          translations: { "de-DE": "Leinen", "fr-FR": "" },
        }
        expect(await save(id, { translations: { "de-DE": "Leinen" } })).toEqual(
          german
        )
        const all = {
          ...german,
          translations: { "de-DE": "Leinen", "fr-FR": "Lin" },
        }
        expect(await save(id, { translations: { "fr-FR": "Lin" } })).toEqual(
          all
        )
        expect(await save(id, {})).toEqual(all)
        expect(await read(id)).toEqual(all)
        expect(await stored()).toEqual([
          [id, "de-DE", "Leinen"],
          [id, "fr-FR", "Lin"],
        ])

        expect(await save(id, { alt: "  " })).toEqual({ ...all, alt: "" })
        // The file keeps its name.
        expect(await newFiles()).toEqual([await fileIdOf(id)])
      })

      it("removes a translation that is empty", async () => {
        const { id } = await upload()
        await save(id, { translations: { "de-DE": "Leinen", "fr-FR": "Lin" } })

        const saved = await save(id, { translations: { "de-DE": " " } })

        expect(saved.translations).toEqual({ "de-DE": "", "fr-FR": "Lin" })
        expect(await read(id)).toEqual(saved)
        const other = await upload()
        await save(other.id, { translations: { "de-DE": "" } })
        expect((await stored()).map(([owner]: string[]) => owner)).toEqual([
          id,
          id,
        ])
      })

      it("takes a language code in any case, as Medusa does", async () => {
        const { id } = await upload()

        const { translations } = await save(id, {
          translations: { "de-de": "Leinen" },
        })

        expect(translations).toEqual({ "de-DE": "Leinen", "fr-FR": "" })
      })

      it("shows and replaces a text that was changed in Medusa's screen", async () => {
        const { id } = await upload()
        await save(id, { translations: { "de-DE": "Leinen" } })
        const [row] = await medusa().listTranslations({ reference_id: id })
        const { status } = await api.post(
          "/admin/translations/batch",
          { update: [{ id: row.id, translations: { alt: "Tuch" } }] },
          admin
        )
        expect(status).toBe(200)

        expect((await read(id)).translations["de-DE"]).toBe("Tuch")
        const saved = await save(id, { translations: { "de-DE": "Stoff" } })
        expect(saved.translations["de-DE"]).toBe("Stoff")
      })

      it("shows only the languages that the store has now", async () => {
        const { id } = await upload()
        await save(id, { translations: { "de-DE": "Leinen" } })

        await setStoreLocales("lv-LV")
        expect((await read(id)).translations).toEqual({ "lv-LV": "" })
        await setStoreLocales("de-DE")
        expect((await read(id)).translations).toEqual({ "de-DE": "Leinen" })
      })

      it("refuses what an image cannot have, and changes nothing", async () => {
        const image = await upload()

        for (const [body, code] of [
          [{ name: "" }, "required"],
          [{ name: " \n" }, "required"],
          [{ name: "a".repeat(256) }, "too_long"],
          [{ alt: "a\0b" }, "invalid_text"],
          [{ translations: { "de-DE": "\ud83d" } }, "invalid_text"],
          [{ translations: { "lv-LV": "Lins" } }, "unknown_locale"],
          [{ translations: { "en-US": "Linen" } }, "original_locale"],
          [{ translations: { german: "Leinen", "": "" } }, "unknown_locale"],
          [{ translations: { "": "Leinen" } }, "invalid_locale"],
          [
            { translations: { "de-DE": "Leinen", "de-de": "Leinen" } },
            "duplicate_locale",
          ],
          [{ name: 1 }, undefined],
          [{ alt: null }, undefined],
          [{ translations: { "de-DE": null } }, undefined],
          [{ translations: ["Leinen"] }, undefined],
          [{ url: "https://example.com" }, undefined],
        ] as [object, string | undefined][]) {
          // Something valid beside it is not saved either.
          const { status, data } = await post(`/${image.id}`, {
            ...("alt" in body ? { name: "New" } : { alt: "New" }),
            ...body,
          })
          expect({ body, status, type: data.type, code: data.code }).toEqual({
            body,
            status: 400,
            type: "invalid_data",
            code,
          })
        }
        expect(await read(image.id)).toEqual(image)
        expect(await stored()).toEqual([])
      })

      it("changes nothing when Medusa fails halfway", async () => {
        const { id } = await upload()
        const before = await save(id, {
          alt: "Linen",
          translations: { "de-DE": "Leinen" },
        })
        // The French text is added before the German one fails.
        const update = failingMedusa()

        const { status } = await post(`/${id}`, {
          name: "New.png",
          alt: "New",
          translations: { "de-DE": "Neu", "fr-FR": "Nouveau" },
        })

        expect(status).toBe(500)
        expect(update).toHaveBeenCalled()
        expect(await read(id)).toEqual(before)
        expect(await stored()).toEqual([
          [id, "de-DE", "Leinen"],
          [id, "fr-FR", ""],
        ])
      })

      it("puts the translations back when the image cannot be written", async () => {
        const { id } = await upload()
        const before = await save(id, { translations: { "de-DE": "Leinen" } })

        await refusing("update", async () => {
          const { status } = await post(`/${id}`, {
            alt: "New",
            translations: { "de-DE": "Neu" },
          })
          expect(status).toBe(500)
        })

        expect(await read(id)).toEqual(before)
      })

      it.each([
        ["with translations", { translations: { "de-DE": "Neu" } }],
        ["without translations", {}],
      ])(
        "changes nothing when Medusa fails after a save %s",
        async (_, texts) => {
          const { id } = await upload()
          const before = await save(id, {
            alt: "Linen",
            translations: { "de-DE": "Leinen" },
          })
          const committed = failingEvents()

          const { status } = await post(`/${id}`, {
            name: "New.png",
            alt: "New",
            ...texts,
          })

          expect(status).toBe(500)
          expect(committed[0]).toMatchObject([{ name: "New.png", alt: "New" }])
          expect(await read(id)).toEqual(before)
        }
      )

      it("is undone when a later step fails, but not what changed since", async () => {
        const { id } = await upload()
        const before = await save(id, {
          alt: "Linen",
          translations: { "de-DE": "Leinen", "fr-FR": "Lin" },
        })
        const fail = async () =>
          await expect(
            failingSaveWorkflow(getContainer()).run({
              input: {
                id,
                name: "New.png",
                alt: "New",
                translations: { "de-DE": "Neu", "fr-FR": "Nouveau" },
              },
            })
          ).rejects.toMatchObject({ message: "A later step" })

        await fail()
        expect(await read(id)).toEqual(before)

        meanwhile = async () =>
          await save(id, { alt: "Later", translations: { "de-DE": "Später" } })
        await fail()
        expect(await read(id)).toEqual({
          ...before,
          alt: "Later",
          translations: { "de-DE": "Später", "fr-FR": "Lin" },
        })

        meanwhile = async () => await remove(id)
        await fail()
        expect((await get(`/${id}`)).status).toBe(404)
        expect(await stored()).toEqual([])
      })

      it("works for more saves at once than there are connections", async () => {
        const { id } = await upload()

        const answers = await Promise.all(
          Array.from({ length: 25 }, async (_, index) =>
            save(id, {
              alt: `Alt ${index}`,
              translations: { "de-DE": `Text ${index}` },
            })
          )
        )

        // Whoever was last, both texts are from the same save.
        const { alt, translations } = await read(id)
        expect(answers.map((image) => image.alt)).toContain(alt)
        expect(translations["de-DE"]).toBe(alt.replace("Alt", "Text"))
      })
    })

    describe("a delete", () => {
      it("removes the image, its translations and its file", async () => {
        const { id } = await upload()
        await save(id, { translations: { "de-DE": "Leinen" } })
        const other = await upload()
        await save(other.id, { translations: { "de-DE": "Tuch" } })

        const { status, data } = await remove(id)

        expect(status).toBe(200)
        expect(data).toEqual({ id, object: "image", deleted: true })
        expect((await get(`/${id}`)).status).toBe(404)
        expect((await rows()).map((row) => row.id)).toEqual([other.id])
        expect(await stored()).toEqual([[other.id, "de-DE", "Tuch"]])
        expect(await newFiles()).toEqual([await fileIdOf(other.id)])
      })

      it("succeeds when the file cannot be deleted, and logs it", async () => {
        const { id } = await upload()
        const fileId = await fileIdOf(id)
        const error = logged()
        jest
          .spyOn(files(), "deleteFiles")
          .mockRejectedValue(new Error("Storage failed"))

        expect((await remove(id)).status).toBe(200)

        expect(error).toHaveBeenCalledWith(expect.stringContaining(fileId))
        expect(await rows()).toEqual([])
        expect(await newFiles()).toEqual([fileId])
      })

      it("deletes the file too when Medusa fails after the image is gone", async () => {
        const { id } = await upload()
        await save(id, { translations: { "de-DE": "Leinen" } })
        const error = logged()
        const committed = failingEvents()

        expect((await remove(id)).status).toBe(200)

        expect(committed).toEqual([[]])
        expect(error).toHaveBeenCalledWith(expect.stringContaining(id))
        expect(await stored()).toEqual([])
        expect(await newFiles()).toEqual([])
      })

      it("removes nothing when the image itself cannot be deleted", async () => {
        const { id } = await upload()
        const before = await save(id, { translations: { "de-DE": "Leinen" } })
        const deleted = jest.spyOn(medusa(), "deleteTranslations")

        await refusing("delete", async () => {
          expect((await remove(id)).status).toBe(500)
        })

        expect(deleted).toHaveBeenCalledTimes(1)
        expect(await read(id)).toEqual(before)
        expect(await newFiles()).toEqual([await fileIdOf(id)])
      })
    })

    it("answers 404 for an image that is not there", async () => {
      const { id } = await upload()
      await remove(id)

      for (const missing of [id, "sfimage_nope", "%00"]) {
        for (const { status, data } of [
          await get(`/${missing}`),
          await post(`/${missing}`, { alt: "New" }),
          await post(`/${missing}`, { translations: { "de-DE": "Neu" } }),
          await remove(missing),
        ]) {
          expect({ missing, status, type: data.type }).toEqual({
            missing,
            status: 404,
            type: "not_found",
          })
        }
      }
      expect(await stored()).toEqual([])
    })

    it("refuses anyone without an admin login", async () => {
      const image = await upload()
      const before = await newFiles()
      const { headers } = admin
      admin = { headers: {} }

      for (const { status } of [
        await get(),
        await send([{}]),
        await get(`/${image.id}`),
        await post(`/${image.id}`, { alt: "New" }),
        await remove(image.id),
      ]) {
        expect(status).toBe(401)
      }

      admin = { headers }
      expect(await newFiles()).toEqual(before)
      expect((await get()).data.count).toBe(1)
      expect(await read(image.id)).toEqual(image)
    })
  },
})
