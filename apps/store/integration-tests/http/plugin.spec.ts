import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { PLUGIN_NAME } from "medusa-plugin-storefront-studio/constants"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    it("starts the store with the plugin installed", async () => {
      const config = getContainer().resolve(
        ContainerRegistrationKeys.CONFIG_MODULE
      )

      expect(config.plugins).toContainEqual(
        expect.objectContaining({ resolve: PLUGIN_NAME })
      )

      const response = await api.get("/health")
      expect(response.status).toBe(200)
    })
  },
})
