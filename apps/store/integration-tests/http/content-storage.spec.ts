/**
 * A live store keeps its images in storage that speaks S3, where the other tests
 * use Medusa's local folder. Here the store has Medusa's own S3 provider, and a
 * server beside it that answers as S3 does.
 */
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import S3rver from "@20minutes/s3rver"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ENTRIES, helpersOf, requestsOf, type Config, type Row } from "./helpers"

jest.setTimeout(120 * 1000)

const IMAGES = "/admin/content/images"
const BUCKET = "shop-images"
/** One of its own for each worker of Jest. */
const PORT = 9300 + Number(process.env.JEST_WORKER_ID ?? 1)
const ENDPOINT = `http://localhost:${PORT}`

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

// Jest gives each file an environment of its own. The `env` of Medusa's runner is too
// late in 2.23.0, which reads the store's configuration before it sets that.
Object.assign(process.env, {
  S3_ENDPOINT: ENDPOINT,
  S3_BUCKET: BUCKET,
  // The one key that the server knows.
  S3_ACCESS_KEY_ID: "S3RVER",
  S3_SECRET_ACCESS_KEY: "S3RVER",
})

medusaIntegrationTestRunner({
  testSuite: (suite) => {
    const { api, getContainer } = suite
    const { createChannels, createStorefront, rows, signIn } = helpersOf(suite)

    let admin: Config
    const { createPage, publish } = requestsOf(suite, () => admin)

    const directory = mkdtempSync(join(tmpdir(), "storefront-studio-s3-"))
    let storage: S3rver
    const startStorage = async () => {
      storage = new S3rver({
        port: PORT,
        address: "localhost",
        silent: true,
        // It reckons the signature of `?delete=` differently than Amazon does.
        allowMismatchedSignatures: true,
        directory,
        configureBuckets: [{ name: BUCKET, configs: [] }],
      })
      await storage.run()
    }

    beforeAll(startStorage)
    afterAll(async () => {
      await storage.close()
      rmSync(directory, { recursive: true })
    })
    beforeEach(async () => {
      admin = await signIn("Anna")
    })

    const send = async (name: string): Promise<Row> => {
      const form = new FormData()
      form.append("file", new Blob([new Uint8Array(PNG)]), name)
      return await api
        .post(IMAGES, form, admin)
        .catch(({ response }: Row) => response)
    }
    const upload = async (name = "photo.png"): Promise<Row> => {
      const { status, data } = await send(name)
      expect({ status, message: data.message }).toEqual({ status: 200 })
      return data.image
    }
    const images = async () => await rows("storefront_studio_image")

    it.each(["photo.png", "Über uns #1 50%.png"])(
      "an upload of %s can be opened at its address",
      async (name) => {
        const image = await upload(name)

        expect(image.name).toBe(name)
        expect(image.url).toMatch(`${ENDPOINT}/${BUCKET}/`)
        const answer = await fetch(image.url)
        expect(answer.status).toBe(200)
        expect(answer.headers.get("content-type")).toBe("image/png")
        expect(Buffer.from(await answer.arrayBuffer())).toEqual(PNG)
      }
    )

    it("two uploads with one name are two files", async () => {
      const [first, second] = await Promise.all([upload(), upload()])

      expect(first.url).not.toBe(second.url)
      await api.delete(`${IMAGES}/${second.id}`, admin)
      expect((await fetch(second.url)).status).toBe(404)
      expect((await fetch(first.url)).status).toBe(200)
    })

    it("a visitor gets the address in the storage", async () => {
      const image = await upload()
      const page = await createPage({
        title: "About",
        slug: "about",
        sales_channel_ids: null,
        fields: { seo_image: image.id },
      })
      await publish(page.id, page.draft.revision)
      const visitor = await createStorefront(...(await createChannels("Web")))

      const { data } = await api.get("/store/content/entries/page/about", visitor)
      expect(data.entry.fields.seo_image.url).toBe(image.url)
      expect((await fetch(data.entry.fields.seo_image.url)).status).toBe(200)
      // And the library says that it is used, so it is not deleted.
      const { status } = await api
        .delete(`${IMAGES}/${image.id}`, admin)
        .catch(({ response }: Row) => response)
      expect(status).toBe(400)
      expect((await fetch(image.url)).status).toBe(200)
      expect((await api.get(`${ENTRIES}/${page.id}`, admin)).status).toBe(200)
    })

    it("storage that does not answer stores nothing, and keeps no image from being deleted", async () => {
      const image = await upload()
      const error = jest
        .spyOn(getContainer().resolve(ContainerRegistrationKeys.LOGGER), "error")
        .mockImplementation()
      await storage.close()
      try {
        expect((await send("second.png")).status).toBe(500)
        expect(await images()).toMatchObject([{ id: image.id }])

        const { status } = await api.delete(`${IMAGES}/${image.id}`, admin)
        expect(status).toBe(200)
        expect(await images()).toEqual([])
      } finally {
        await startStorage()
      }
      // The file is left over, and the log says so: from our step, or before Medusa
      // 2.25.9 from its S3 provider, which did not throw.
      expect((await fetch(image.url)).status).toBe(200)
      expect(error).toHaveBeenCalled()
    })
  },
})
