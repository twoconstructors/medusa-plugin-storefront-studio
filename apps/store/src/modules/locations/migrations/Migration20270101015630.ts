import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101015630 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "shop_location" drop constraint if exists "shop_location_entry_id_unique";`);
    this.addSql(`create table if not exists "opening_hours" ("id" text not null, "entry_id" text not null, "rank" integer not null, "days" text not null, "hours" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "opening_hours_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_opening_hours_deleted_at" ON "opening_hours" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_opening_hours_entry_id" ON "opening_hours" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "shop_location" ("id" text not null, "entry_id" text not null, "address" text not null, "phone" text not null default '', "photo" text not null default '', "summary" text not null default '', "opened_on" text not null default '', "seo_title" text not null default '', "seo_description" text not null default '', "seo_image" text not null default '', "hide_from_search" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "shop_location_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_shop_location_deleted_at" ON "shop_location" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_shop_location_entry_id_unique" ON "shop_location" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "opening_hours" cascade;`);

    this.addSql(`drop table if exists "shop_location" cascade;`);
  }

}
