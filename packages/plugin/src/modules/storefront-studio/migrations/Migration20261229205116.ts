import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261229205116 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_menu" drop constraint if exists "storefront_studio_menu_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_menu" ("id" text not null, "entry_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_menu_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_menu_entry_id_unique" ON "storefront_studio_menu" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_menu_item" ("id" text not null, "entry_id" text not null, "rank" integer not null, "label" text not null default '', "link" text not null default '', "depth" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_menu_item_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_menu_item_entry_id" ON "storefront_studio_menu_item" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_menu" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_menu_item" cascade;`);
  }

}
