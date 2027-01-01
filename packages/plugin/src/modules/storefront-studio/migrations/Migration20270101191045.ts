import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101191045 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_redirect" drop constraint if exists "storefront_studio_redirect_channel_unique";`);
    this.addSql(`alter table if exists "storefront_studio_redirect" drop constraint if exists "storefront_studio_redirect_default_unique";`);
    this.addSql(`create table if not exists "storefront_studio_redirect" ("id" text not null, "path" text not null, "query" text not null default '', "reference" text null, "reference_id" text null, "url" text null, "sales_channel_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_redirect_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_redirect_path" ON "storefront_studio_redirect" ("path") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_redirect_default_unique" ON "storefront_studio_redirect" ("path", "query") WHERE sales_channel_id IS NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_redirect_channel_unique" ON "storefront_studio_redirect" ("path", "query", "sales_channel_id") WHERE sales_channel_id IS NOT NULL AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_redirect" cascade;`);
  }

}
