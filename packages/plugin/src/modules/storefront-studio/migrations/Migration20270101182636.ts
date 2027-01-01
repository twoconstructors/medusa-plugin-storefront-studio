import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101182636 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop constraint if exists "storefront_studio_entry_version_scheduled_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop constraint if exists "storefront_studio_entry_version_status_check";`);

    this.addSql(`alter table if exists "storefront_studio_entry_version" add column if not exists "starts_at" timestamptz null, add column if not exists "starts_on" text null, add column if not exists "ends_at" timestamptz null, add column if not exists "refusal" jsonb null;`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" add constraint "storefront_studio_entry_version_status_check" check("status" in ('draft', 'scheduled', 'published'));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_scheduled_unique" ON "storefront_studio_entry_version" ("entry_id") WHERE status = 'scheduled' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_starts_at" ON "storefront_studio_entry_version" ("starts_at") WHERE status = 'scheduled' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_ends_at" ON "storefront_studio_entry_version" ("ends_at") WHERE ends_at IS NOT NULL AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    // The older plugin knows no scheduled versions.
    this.addSql(`delete from "storefront_studio_image_usage" where "version_id" in (select "id" from "storefront_studio_entry_version" where "status" = 'scheduled');`);
    this.addSql(`delete from "storefront_studio_entry_version" where "status" = 'scheduled';`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop constraint if exists "storefront_studio_entry_version_status_check";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_scheduled_unique";`);
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_starts_at";`);
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_ends_at";`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop column if exists "starts_at", drop column if exists "starts_on", drop column if exists "ends_at", drop column if exists "refusal";`);

    this.addSql(`alter table if exists "storefront_studio_entry_version" add constraint "storefront_studio_entry_version_status_check" check("status" in ('draft', 'published'));`);
  }

}
