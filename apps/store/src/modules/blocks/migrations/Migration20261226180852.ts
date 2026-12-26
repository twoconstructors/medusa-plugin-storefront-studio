import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226180852 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "team" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "heading" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_deleted_at" ON "team" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_entry_id" ON "team" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "team_member" ("id" text not null, "entry_id" text not null, "block_id" text not null, "rank" integer not null, "name" text not null, "role" text not null default '', "photo" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "team_member_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_member_deleted_at" ON "team_member" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_team_member_entry_id" ON "team_member" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "testimonial" ("id" text not null, "entry_id" text not null, "rank" integer not null, "locales" text[] null, "quote" text not null, "author" text not null default '', "photo" text not null default '', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "testimonial_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_testimonial_deleted_at" ON "testimonial" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_testimonial_entry_id" ON "testimonial" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "team" cascade;`);

    this.addSql(`drop table if exists "team_member" cascade;`);

    this.addSql(`drop table if exists "testimonial" cascade;`);
  }

}
