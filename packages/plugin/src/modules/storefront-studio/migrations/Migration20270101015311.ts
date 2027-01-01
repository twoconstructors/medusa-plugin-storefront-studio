import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101015311 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_old_address" ("id" text not null, "entry_id" text not null, "locale" text null, "slug" text not null, "stopped_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_old_address_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_old_address_entry_id" ON "storefront_studio_old_address" ("entry_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_old_address_slug" ON "storefront_studio_old_address" ("slug") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_old_address" cascade;`);
  }

}
