import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226035219 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_faq" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_faq_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_faq_entry_id" ON "storefront_studio_faq" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_faq_item" ("id" text not null, "entry_id" text not null, "block_id" text not null, "rank" integer not null, "question" text not null, "answer" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_faq_item_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_faq_item_entry_id" ON "storefront_studio_faq_item" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_faq" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_faq_item" cascade;`);
  }

}
