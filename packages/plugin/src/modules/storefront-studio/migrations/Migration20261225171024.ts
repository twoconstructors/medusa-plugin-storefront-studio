import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261225171024 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_image_usage" drop constraint if exists "storefront_studio_image_usage_version_id_image_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_image_usage" ("id" text not null, "entry_id" text not null, "image_id" text not null, "version_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_image_usage_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_image_usage_version_id_image_id_unique" ON "storefront_studio_image_usage" ("version_id", "image_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_image_usage_image_id" ON "storefront_studio_image_usage" ("image_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_image_usage_entry_id" ON "storefront_studio_image_usage" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_image_usage" cascade;`);
  }

}
