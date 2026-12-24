import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
  },
  plugins: [
    {
      resolve: "medusa-plugin-storefront-studio",
      options: {
        defaultLocale: "en-US",
        // Not in Medusa's list of languages, and its admin cannot add one.
        extraLocales: [{ code: "lv-LV", name: "Latvian (Latvia)" }],
        storefronts: [
          {
            name: "Test storefront",
            url: process.env.STOREFRONT_URL || "http://localhost:8000",
          },
        ],
      },
    },
  ],
})
