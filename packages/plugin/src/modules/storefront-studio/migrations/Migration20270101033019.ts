import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101033019 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_post_category" drop constraint if exists "storefront_studio_post_category_entry_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_post" drop constraint if exists "storefront_studio_post_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_post" ("id" text not null, "entry_id" text not null, "excerpt" text not null default '', "cover" text not null default '', "author" text not null default '', "date" text not null default '', "categories" text[] not null, "seo_title" text not null default '', "seo_description" text not null default '', "seo_image" text not null default '', "hide_from_search" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_post_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_post_entry_id_unique" ON "storefront_studio_post" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_post_category" ("id" text not null, "entry_id" text not null, "description" text not null default '', "seo_title" text not null default '', "seo_description" text not null default '', "seo_image" text not null default '', "hide_from_search" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_post_category_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_post_category_entry_id_unique" ON "storefront_studio_post_category" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_post" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_post_category" cascade;`);
  }

}
