import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261229204947 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_contact_form" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null, "intro" text not null default '', "success_message" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_contact_form_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_contact_form_entry_id" ON "storefront_studio_contact_form" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "storefront_studio_form_submission" ("id" text not null, "entry_id" text not null, "entry_type" text not null, "block_id" text not null, "entry_title" text not null default '', "locale" text null, "sales_channel_id" text null, "name" text not null, "email" text not null, "message" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_form_submission_pkey" primary key ("id"));`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_contact_form" cascade;`);

    this.addSql(`drop table if exists "storefront_studio_form_submission" cascade;`);
  }

}
