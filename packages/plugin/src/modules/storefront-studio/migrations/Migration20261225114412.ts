import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261225114412 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry_translation" drop constraint if exists "storefront_studio_entry_translation_entry_id_locale_unique";`);
    this.addSql(`alter table if exists "storefront_studio_entry_translation" drop constraint if exists "storefront_studio_entry_translation_entry_id_unique";`);
    this.addSql(`create table if not exists "storefront_studio_entry_translation" ("id" text not null, "entry_id" text not null, "locale" text null, "total" integer not null, "missing" integer not null, "outdated" integer not null, "is_enabled" boolean not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_entry_translation_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_translation_entry_id_unique" ON "storefront_studio_entry_translation" ("entry_id") WHERE locale IS NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_translation_entry_id_locale_unique" ON "storefront_studio_entry_translation" ("entry_id", "locale") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_entry_translation" cascade;`);
  }

}
