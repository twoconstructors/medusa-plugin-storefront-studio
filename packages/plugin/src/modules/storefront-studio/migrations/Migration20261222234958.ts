import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222234958 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_placement" drop constraint if exists "storefront_studio_placement_role_sales_channel_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_placement" drop constraint if exists "storefront_studio_placement_role_unique";`);
    this.addSql(`create table if not exists "storefront_studio_placement" ("id" text not null, "entry_id" text not null, "role" text not null, "sales_channel_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_placement_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_placement_role_unique" ON "storefront_studio_placement" ("role") WHERE sales_channel_id IS NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_placement_role_sales_channel_id_unique" ON "storefront_studio_placement" ("role", "sales_channel_id") WHERE sales_channel_id IS NOT NULL AND deleted_at IS NULL;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_type_published_at_id" ON "storefront_studio_entry" ("type", "published_at", "id") WHERE slug IS NOT NULL AND deleted_at IS NULL;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_channel_sales_channel_id" ON "storefront_studio_entry_channel" ("sales_channel_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_placement" cascade;`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_type_published_at_id";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_channel_sales_channel_id";`);
  }

}
