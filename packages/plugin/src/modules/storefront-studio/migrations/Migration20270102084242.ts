import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270102084242 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_storefront_studio_form_submission_block_id_created_at" ON "storefront_studio_form_submission" ("block_id", "created_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_storefront_studio_form_submission_block_id_created_at";`);
  }

}
