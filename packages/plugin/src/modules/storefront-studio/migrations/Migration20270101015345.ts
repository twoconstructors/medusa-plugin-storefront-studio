import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101015345 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_collection_content" drop constraint if exists "storefront_studio_collection_content_entry_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_category_content" drop constraint if exists "storefront_studio_category_content_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_category_content" ("id" text not null, "entry_id" text not null, "description" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_category_content_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_category_content_entry_id_unique" ON "storefront_studio_category_content" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_collection_content" ("id" text not null, "entry_id" text not null, "description" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_collection_content_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_collection_content_entry_id_unique" ON "storefront_studio_collection_content" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_category_content" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_collection_content" cascade;`);
  }

}
