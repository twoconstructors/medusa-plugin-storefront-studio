import { loadEnv, defineConfig } from "@medusajs/framework/utils"
import { defineBlock, field } from "medusa-plugin-storefront-studio/blocks"
import { Team } from "./src/modules/blocks/models/team"
import { TeamMember } from "./src/modules/blocks/models/team-member"
import { Testimonial } from "./src/modules/blocks/models/testimonial"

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
  modules: [{ resolve: "./src/modules/blocks" }],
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
        blocks: [
          defineBlock({
            type: "testimonial",
            label: "Testimonial",
            description: "A quote with a name and photo",
            module: "blocks",
            model: Testimonial,
            fields: {
              quote: field.textarea({ required: true }),
              author: field.text({ label: "Name" }),
              photo: field.image(),
            },
          }),
          defineBlock({
            type: "team",
            label: "Team",
            description: "People with their role and photo",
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
                  role: field.text(),
                  photo: field.image(),
                },
              }),
            },
          }),
        ],
      },
    },
  ],
})
