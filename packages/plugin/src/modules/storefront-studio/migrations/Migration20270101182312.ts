import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101182312 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_product_in_entry" drop constraint if exists "storefront_studio_product_in_entry_unique";`);
    this.addSql(`create table if not exists "storefront_studio_product_in_entry" ("id" text not null, "entry_id" text not null, "reference" text not null, "reference_id" text not null, "field" text not null, "product_id" text not null, "rank" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "storefront_studio_product_in_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_storefront_studio_product_in_entry_unique" ON "storefront_studio_product_in_entry" ("reference", "reference_id", "field", "product_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_product_in_entry_entry_id" ON "storefront_studio_product_in_entry" ("entry_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_product_in_entry_product_id" ON "storefront_studio_product_in_entry" ("product_id") WHERE deleted_at IS NULL;`);

    // By hand from here: the rows go with their entry.
    this.addSql(`alter table "storefront_studio_product_in_entry" add constraint "storefront_studio_product_in_entry_entry_id_foreign" foreign key ("entry_id") references "storefront_studio_entry" ("id") on update cascade on delete cascade;`);
    // The chosen products of the grids that are live and show them.
    this.addSql(`insert into "storefront_studio_product_in_entry" ("id", "entry_id", "reference", "reference_id", "field", "product_id", "rank")
      select 'sfproductin_' || replace(gen_random_uuid()::text, '-', ''), g."entry_id", 'storefront_studio_product_grid', g."id", 'products', chosen."id", min(chosen."place") - 1
      from "storefront_studio_product_grid" g
      join "storefront_studio_entry" e on e."id" = g."entry_id"
      cross join lateral unnest(g."products") with ordinality chosen("id", "place")
      where g."deleted_at" is null and g."source" = 'products'
      group by g."entry_id", g."id", chosen."id";`);

    this.addSql(`alter table if exists "storefront_studio_product_grid" drop column if exists "products";`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_product_grid" add column if not exists "products" text[] not null default '{}';`);
    this.addSql(`update "storefront_studio_product_grid" g set "products" = array(
      select p."product_id" from "storefront_studio_product_in_entry" p
      where p."reference_id" = g."id" and p."field" = 'products' and p."deleted_at" is null order by p."rank"
    );`);
    this.addSql(`alter table if exists "storefront_studio_product_grid" alter column "products" drop default;`);

    this.addSql(`drop table if exists "storefront_studio_product_in_entry" cascade;`);
  }

}
