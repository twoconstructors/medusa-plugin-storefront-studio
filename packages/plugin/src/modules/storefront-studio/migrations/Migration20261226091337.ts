import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226091337 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_product_grid" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null default '', "source" text not null default 'products', "products" text[] not null, "collection" text not null default '', "limit" integer not null default 8, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_product_grid_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_product_grid_entry_id" ON "storefront_studio_product_grid" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_product_grid" cascade;`);
  }

}
