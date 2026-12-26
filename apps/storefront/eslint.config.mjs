import nextVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"
import { defineConfig, globalIgnores } from "eslint/config"

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([".next/", "next-env.d.ts"]),
  {
    rules: {
      // Links are plain, as they are in a rich text.
      "@next/next/no-html-link-for-pages": "off",
      // Next.js's own needs to know where the store keeps its files.
      "@next/next/no-img-element": "off",
    },
  },
])
