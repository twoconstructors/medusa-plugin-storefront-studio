import { Migration } from "@medusajs/framework/mikro-orm/migrations";

// The keys of "storefront_studio_post_in_category" and "storefront_studio_product_in_entry"
// are left out by hand, here and in `down`: they are there since the migrations that made
// the two tables. The models now name them as relations.
export class Migration20270102162006 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry_translation" add column if not exists "slug" text not null default '';`);

    this.addSql(`alter table if exists "storefront_studio_entry_version" add column if not exists "sales_channel_ids" text[] null, add column if not exists "date" text null, add column if not exists "entry_ids" text[] not null default '{}', add column if not exists "block_ids" text[] not null default '{}';`);

    // By hand from here: what the new columns repeat of the content, as `withColumns`
    // writes it. Blocks and the items of lists are objects with an id, in a list.
    this.addSql(`update "storefront_studio_entry_version" v set
      "sales_channel_ids" = case when jsonb_typeof(v."content"->'sales_channel_ids') = 'array'
        then array(select jsonb_array_elements_text(v."content"->'sales_channel_ids')) end,
      "date" = case when jsonb_typeof(v."content"->'fields'->'date') = 'string' then nullif(v."content"->'fields'->>'date', '') end,
      "entry_ids" = case when e."type" = 'post' and jsonb_typeof(v."content"->'fields'->'categories') = 'array'
        then array(select distinct jsonb_array_elements_text(v."content"->'fields'->'categories')) else '{}' end,
      "block_ids" = array(
        select distinct part->>'id'
        from (
          select b as owner, b as part from jsonb_array_elements(case when jsonb_typeof(v."content"->'blocks') = 'array' then v."content"->'blocks' else '[]' end) b
          union all
          select o.owner, i
          from (
            select v."content" as owner
            union all
            select b from jsonb_array_elements(case when jsonb_typeof(v."content"->'blocks') = 'array' then v."content"->'blocks' else '[]' end) b
          ) o
          cross join lateral jsonb_each(case when jsonb_typeof(o.owner->'fields') = 'object' then o.owner->'fields' else '{}' end) f
          cross join lateral jsonb_array_elements(case when jsonb_typeof(f.value) = 'array' then f.value else '[]' end) i
        ) parts
        where jsonb_typeof(part) = 'object' and part->>'id' is not null
      )
      from "storefront_studio_entry" e where e."id" = v."entry_id";`);
    this.addSql(`update "storefront_studio_entry_translation" t
      set "slug" = coalesce(v."content"->'translations'->t."locale"->>'slug', '')
      from "storefront_studio_entry_version" v
      where v."entry_id" = t."entry_id" and v."status" = 'draft' and v."deleted_at" is null and t."locale" is not null;`);
    // As the models have them: what writes a version has to know these columns.
    this.addSql(`alter table if exists "storefront_studio_entry_version" alter column "entry_ids" drop default, alter column "block_ids" drop default;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_entry_id_status" ON "storefront_studio_entry_version" ("entry_id", "status") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_entry_ids" ON "storefront_studio_entry_version" USING GIN ("entry_ids") WHERE status = 'draft' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_entry_version_block_ids" ON "storefront_studio_entry_version" USING GIN ("block_ids") WHERE deleted_at IS NULL;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_placement_entry_id" ON "storefront_studio_placement" ("entry_id") WHERE deleted_at IS NULL;`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_post_in_category_entry_id" ON "storefront_studio_post_in_category" ("entry_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "storefront_studio_entry_translation" drop column if exists "slug";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_entry_id_status";`);
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_entry_ids";`);
    this.addSql(`drop index if exists "IDX_storefront_studio_entry_version_block_ids";`);
    this.addSql(`alter table if exists "storefront_studio_entry_version" drop column if exists "sales_channel_ids", drop column if exists "date", drop column if exists "entry_ids", drop column if exists "block_ids";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_placement_entry_id";`);

    this.addSql(`drop index if exists "IDX_storefront_studio_post_in_category_entry_id";`);
  }

}
