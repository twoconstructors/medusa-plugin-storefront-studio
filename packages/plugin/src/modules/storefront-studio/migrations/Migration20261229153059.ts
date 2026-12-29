import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261229153059 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_settings" drop constraint if exists "storefront_studio_settings_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_settings" ("id" text not null, "entry_id" text not null, "site_name" text not null, "logo" text not null default '', "footer_text" text not null default '', "email" text not null default '', "phone" text not null default '', "announcement" text not null default '', "seo_title" text not null default '', "seo_description" text not null default '', "seo_image" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_settings_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_settings_entry_id_unique" ON "storefront_studio_settings" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_social_link" ("id" text not null, "entry_id" text not null, "rank" integer not null, "network" text not null default 'instagram', "link" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_social_link_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_social_link_entry_id" ON "storefront_studio_social_link" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_settings" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_social_link" cascade;`);
  }

}
