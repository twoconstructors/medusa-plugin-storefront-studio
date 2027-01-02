import { defineConfig } from "eslint/config"
import tseslint from "typescript-eslint"

// Apart from the rules for the code, because Medusa's leave out every test. A promise
// that nothing waits for lets a test pass before it has looked.
export default defineConfig([
  {
    files: ["src/**/__tests__/**/*.ts"],
    extends: [tseslint.configs.base],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json", "./src/admin/tsconfig.tests.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
    },
  },
])
