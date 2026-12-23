import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223102446 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry" add column if not exists "texts_version_id" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry" drop column if exists "texts_version_id";`);
  }

}
