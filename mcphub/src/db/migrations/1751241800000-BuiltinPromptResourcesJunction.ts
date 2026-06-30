import { MigrationInterface, QueryRunner } from 'typeorm';

export class BuiltinPromptResourcesJunction1751241800000 implements MigrationInterface {
  name = 'BuiltinPromptResourcesJunction1751241800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "builtin_prompt_resources" (
        "prompt_id"   uuid NOT NULL,
        "resource_id" uuid NOT NULL,
        CONSTRAINT "PK_builtin_prompt_resources" PRIMARY KEY ("prompt_id", "resource_id"),
        CONSTRAINT "FK_bpr_prompt"   FOREIGN KEY ("prompt_id")   REFERENCES "builtin_prompts"("id")   ON DELETE CASCADE,
        CONSTRAINT "FK_bpr_resource" FOREIGN KEY ("resource_id") REFERENCES "builtin_resources"("id") ON DELETE CASCADE
      )
    `);

    // Migrate existing URI-based data: match stored URIs to resource rows by uri column
    await queryRunner.query(`
      INSERT INTO "builtin_prompt_resources" ("prompt_id", "resource_id")
      SELECT bp.id, br.id
      FROM "builtin_prompts" bp
      CROSS JOIN LATERAL json_array_elements_text(bp.resources::json) AS uri(value)
      JOIN "builtin_resources" br ON br.uri = uri.value
      WHERE bp.resources IS NOT NULL
        AND bp.resources <> 'null'
      ON CONFLICT DO NOTHING
    `);

    await queryRunner.query(`ALTER TABLE "builtin_prompts" DROP COLUMN IF EXISTS "resources"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "builtin_prompts" ADD COLUMN IF NOT EXISTS "resources" text`);

    // Restore URI arrays from junction table
    await queryRunner.query(`
      UPDATE "builtin_prompts" bp
      SET resources = sub.uris
      FROM (
        SELECT bpr.prompt_id,
               json_agg(br.uri)::text AS uris
        FROM "builtin_prompt_resources" bpr
        JOIN "builtin_resources" br ON br.id = bpr.resource_id
        GROUP BY bpr.prompt_id
      ) sub
      WHERE bp.id = sub.prompt_id
    `);

    await queryRunner.query(`DROP TABLE IF EXISTS "builtin_prompt_resources"`);
  }
}
