import { Migration } from "@medusajs/framework/mikro-orm/migrations";

const REFERENCES = [
  ["storefront_studio_post_in_category_entry_id_foreign", "entry_id"],
  ["storefront_studio_post_in_category_category_id_foreign", "category_id"],
];

export class Migration20270101084656 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_post_in_category" drop constraint if exists "storefront_studio_post_in_category_unique";`);
    this.addSql(`create table if not exists "storefront_studio_post_in_category" ("id" text not null, "entry_id" text not null, "category_id" text not null, "rank" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_post_in_category_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_post_in_category_unique" ON "storefront_studio_post_in_category" ("entry_id", "category_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_post_in_category_category_id" ON "storefront_studio_post_in_category" ("category_id") WHERE deleted_at IS NULL;`);

    // By hand from here: the database keeps out a category or a post that is not there,
    // and takes the rows away with either.
    for (const [name, column] of REFERENCES) {
      this.addSql(`alter table "storefront_studio_post_in_category" add constraint "${name}" foreign key ("${column}") references "storefront_studio_entry" ("id") on update cascade on delete cascade;`);
    }
    // The categories of the posts that are live, without those that are gone.
    this.addSql(`insert into "storefront_studio_post_in_category" ("id", "entry_id", "category_id", "rank")
      select 'sfpostin_' || replace(gen_random_uuid()::text, '-', ''), p."entry_id", c."id", min(named."place") - 1
      from "storefront_studio_post" p
      join "storefront_studio_entry" e on e."id" = p."entry_id"
      cross join lateral unnest(p."categories") with ordinality named("id", "place")
      join "storefront_studio_entry" c on c."id" = named."id" and c."type" = 'post_category' and c."deleted_at" is null
      where p."deleted_at" is null
      group by p."entry_id", c."id";`);

    this.addSql(`alter table if exists "storefront_studio_post" drop column if exists "categories";`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_post" add column if not exists "categories" text[] not null default '{}';`);
    this.addSql(`update "storefront_studio_post" p set "categories" = array(
      select c."category_id" from "storefront_studio_post_in_category" c
      where c."entry_id" = p."entry_id" and c."deleted_at" is null order by c."rank"
    );`);
    this.addSql(`alter table if exists "storefront_studio_post" alter column "categories" drop default;`);

    this.addSql(`drop table if exists "storefront_studio_post_in_category" cascade;`);
  }

}
