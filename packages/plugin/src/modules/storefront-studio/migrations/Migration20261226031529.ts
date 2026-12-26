import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226031529 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_call_to_action" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null, "text" text not null default '', "button_label" text not null, "button_link" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_call_to_action_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_call_to_action_entry_id" ON "storefront_studio_call_to_action" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_image_with_text" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "image" text not null, "heading" text not null, "text" text not null, "image_side" text not null default 'left', "button_label" text not null default '', "button_link" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_image_with_text_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_image_with_text_entry_id" ON "storefront_studio_image_with_text" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_call_to_action" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_image_with_text" cascade;`);
  }

}
