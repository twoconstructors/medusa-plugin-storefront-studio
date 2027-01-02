import { loadEnv, defineConfig } from "@medusajs/framework/utils"
import { defineBlock, field } from "medusa-plugin-storefront-studio/blocks"
import { defineContentType } from "medusa-plugin-storefront-studio/content-types"
import { Team } from "./src/modules/blocks/models/team"
import { TeamMember } from "./src/modules/blocks/models/team-member"
import { Testimonial } from "./src/modules/blocks/models/testimonial"
import { OpeningHours } from "./src/modules/locations/models/opening-hours"
import { ShopLocation } from "./src/modules/locations/models/shop-location"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

const s3Storage = (endpoint: string) => ({
  resolve: "@medusajs/medusa/file",
  options: {
    providers: [
      {
        resolve: "@medusajs/medusa/file-s3",
        id: "s3",
        options: {
          endpoint,
          bucket: process.env.S3_BUCKET,
          file_url: `${endpoint}/${process.env.S3_BUCKET}`,
          access_key_id: process.env.S3_ACCESS_KEY_ID,
          secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
          region: "us-east-1",
          // The bucket is a part of the path, as MinIO and others have it.
          additional_client_config: { forcePathStyle: true },
        },
      },
    ],
  },
})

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
  modules: [
    { resolve: "./src/modules/blocks" },
    { resolve: "./src/modules/locations" },
    // A test sets it. Without it, Medusa keeps files in the folder `static`.
    ...(process.env.S3_ENDPOINT ? [s3Storage(process.env.S3_ENDPOINT)] : []),
  ],
  plugins: [
    {
      resolve: "medusa-plugin-storefront-studio",
      options: {
        defaultLocale: "en-US",
        // The browser tests do not ask npm.
        updateCheck: process.env.UPDATE_CHECK !== "false",
        // Not in Medusa's list of languages, and its admin cannot add one.
        extraLocales: [{ code: "lv-LV", name: "Latvian (Latvia)" }],
        storefronts: [
          {
            name: "Test storefront",
            url: process.env.STOREFRONT_URL || "http://localhost:8000",
          },
        ],
        contentTypes: [
          defineContentType({
            type: "shop_location",
            label: "Shop location",
            plural: "Shop locations",
            path: "/locations/:slug",
            module: "locations",
            model: ShopLocation,
            fields: {
              // Beside the address of its page, which the editor calls "Address".
              address: field.textarea({ label: "Street address", required: true }),
              phone: field.text(),
              opened_on: field.date({ label: "Open since" }),
              photo: field.image(),
              summary: field.textarea(),
              hours: field.list({
                label: "Opening hours",
                itemLabel: "Days",
                model: OpeningHours,
                fields: {
                  days: field.text({ required: true }),
                  hours: field.text(),
                },
              }),
              seo_title: field.text({ label: "Title" }),
              seo_description: field.textarea({ label: "Description" }),
              seo_image: field.image({ label: "Sharing image" }),
              hide_from_search: field.boolean({
                label: "Hide from search engines",
              }),
            },
          }),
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
