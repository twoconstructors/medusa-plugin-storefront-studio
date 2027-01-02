const { MetadataStorage } = require("@medusajs/framework/mikro-orm/core")

MetadataStorage.clear()

// Or each publish of the API tests would call the storefront of `pnpm dev`. Empty
// rather than missing, so that `.env` does not fill it in.
process.env.REVALIDATE_SECRET = "";

// A test of the version needs the check, and answers in place of npm.
process.env.UPDATE_CHECK = "";
