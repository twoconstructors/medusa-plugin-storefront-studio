import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223095341 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_locale_slug_locale" ON "storefront_studio_entry_locale" ("slug", "locale") WHERE slug IS NOT NULL AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_locale_slug_locale";`);
  }

}
