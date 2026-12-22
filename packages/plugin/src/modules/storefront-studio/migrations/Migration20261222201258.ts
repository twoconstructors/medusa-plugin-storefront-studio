import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222201258 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_page" drop constraint if exists "storefront_studio_page_entry_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop constraint if exists "storefront_studio_entry_version_entry_id_number_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop constraint if exists "storefront_studio_entry_version_entry_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_locale" drop constraint if exists "storefront_studio_entry_locale_entry_id_locale_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_channel" drop constraint if exists "storefront_studio_entry_channel_unique";`);
    this.addSql(`create table if not exists "storefront_studio_entry" ("id" text not null, "type" text not null, "title" text not null default '', "slug" text null, "record_id" text null, "all_channels" boolean not null default true, "published_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_type_slug" ON "storefront_studio_entry" ("type", "slug") WHERE slug IS NOT NULL AND deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_entry_channel" ("id" text not null, "entry_id" text not null, "sales_channel_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_entry_channel_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_channel_unique" ON "storefront_studio_entry_channel" ("entry_id", "sales_channel_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_entry_locale" ("id" text not null, "entry_id" text not null, "locale" text not null, "slug" text null, "is_enabled" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_entry_locale_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_locale_entry_id_locale_unique" ON "storefront_studio_entry_locale" ("entry_id", "locale") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_entry_version" ("id" text not null, "entry_id" text not null, "number" integer null, "status" text check ("status" in ('draft', 'published')) not null, "revision" integer not null, "title" text not null, "slug" text not null, "content" jsonb not null, "created_by" text null, "updated_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_entry_version_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_entry_id_unique" ON "storefront_studio_entry_version" ("entry_id") WHERE status = 'draft' AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_entry_id_number_unique" ON "storefront_studio_entry_version" ("entry_id", "number") WHERE number IS NOT NULL AND deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_hero" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null, "text" text not null default '', "image" text not null default '', "button_label" text not null default '', "button_link" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_hero_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_hero_entry_id" ON "storefront_studio_hero" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_page" ("id" text not null, "entry_id" text not null, "seo_title" text not null default '', "seo_description" text not null default '', "seo_image" text not null default '', "hide_from_search" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_page_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_page_entry_id_unique" ON "storefront_studio_page" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_rich_text" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "content" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_rich_text_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_rich_text_entry_id" ON "storefront_studio_rich_text" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_entry" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_entry_channel" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_entry_locale" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_entry_version" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_hero" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_page" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_rich_text" cascade;`);
  }

}
