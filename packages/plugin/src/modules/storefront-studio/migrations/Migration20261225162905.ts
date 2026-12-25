import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261225162905 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "storefront_studio_image" ("id" text not null, "file_id" text not null, "url" text not null, "name" text not null, "type" text not null, "size" integer not null, "width" integer null, "height" integer null, "alt" text not null default '', "created_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_image_pkey" primary key ("id"));`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "storefront_studio_image" cascade;`);
  }

}
