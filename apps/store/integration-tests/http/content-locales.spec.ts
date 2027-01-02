import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { asValue } from "@medusajs/framework/awilix"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  Modules,
} from "@medusajs/framework/utils"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "medusa-plugin-storefront-studio/modules/storefront-studio"

jest.setTimeout(120 * 1000)

const MODULE = "medusa-plugin-storefront-studio/modules/storefront-studio"

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    const latvian = async () =>
      await getContainer()
        .resolve(Modules.TRANSLATION)
        .listLocales({ code: "lv-LV" })

    /** What Medusa does last when a server starts. */
    const start = async () => await MedusaModule.onApplicationStart()

    describe("the option extraLocales", () => {
      it("adds a language to Medusa's list once, also after a second start", async () => {
        const added = await latvian()
        expect(added).toMatchObject([
          { code: "lv-LV", name: "Latvian (Latvia)" },
        ])

        await start()

        expect(await latvian()).toEqual(added)
      })

      it("adds it once when two servers start together", async () => {
        const translations = getContainer().resolve(Modules.TRANSLATION)
        const { id } = (await latvian())[0]!
        await translations.deleteLocales(id)
        expect(await latvian()).toEqual([])
        const error = jest.spyOn(
          getContainer().resolve(ContainerRegistrationKeys.LOGGER),
          "error"
        )

        await Promise.all([start(), start()])

        expect(await latvian()).toHaveLength(1)
        expect(error).not.toHaveBeenCalled()
        error.mockRestore()
      })
    })

    describe("the option defaultLocale", () => {
      it("names the language of the originals", async () => {
        const service = getContainer().resolve<StorefrontStudioService>(
          STOREFRONT_STUDIO_MODULE
        )
        expect(await service.getDefaultLocale()).toBe("en-US")
      })
    })

    describe("a malformed option", () => {
      it.each([
        ["defaultLocale", { defaultLocale: "English (US)" }],
        ["extraLocales", { extraLocales: "lv-LV" }],
        ["extraLocales[0].name", { extraLocales: [{ code: "lv-LV" }] }],
      ])("stops the start and is named: %s", async (name, options) => {
        const container = getContainer()
        const sharedContainer = createMedusaContainer()
        for (const key of [
          ContainerRegistrationKeys.LOGGER,
          ContainerRegistrationKeys.CONFIG_MODULE,
          ContainerRegistrationKeys.PG_CONNECTION,
        ]) {
          sharedContainer.register(key, asValue(container.resolve(key)))
        }

        // How Medusa loads the module with a store's options when it starts.
        await expect(
          MedusaModule.bootstrap({
            moduleKey: "malformed",
            defaultPath: MODULE,
            declaration: { scope: "internal", resolve: MODULE, options },
            sharedContainer,
          })
        ).rejects.toThrow(`The option "${name}" of`)
      })
    })
  },
})
