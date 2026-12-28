import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261228152942 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry" drop constraint if exists "storefront_studio_entry_type_record_id_unique";`);
    this.addSql(`alter table if exists "storefront_studio_product_description" drop constraint if exists "storefront_studio_product_description_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_product_description" ("id" text not null, "entry_id" text not null, "description" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_product_description_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_product_description_entry_id_unique" ON "storefront_studio_product_description" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_type_record_id_unique" ON "storefront_studio_entry" ("type", "record_id") WHERE record_id IS NOT NULL AND deleted_at IS NULL;`);

    // By hand: the generator does not notice a new condition of an index.
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_type_published_at_id";`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_type_published_at_id" ON "storefront_studio_entry" ("type", "published_at", "id") WHERE published_at IS NOT NULL AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_product_description" cascade;`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_type_record_id_unique";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_type_published_at_id";`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_type_published_at_id" ON "storefront_studio_entry" ("type", "published_at", "id") WHERE slug IS NOT NULL AND deleted_at IS NULL;`);
  }

}
