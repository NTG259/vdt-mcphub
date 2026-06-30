import { MigrationInterface, QueryRunner } from 'typeorm';

export class GroupServerJunction1751242000000 implements MigrationInterface {
  name = 'GroupServerJunction1751242000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "group_servers" (
        "group_id"    uuid          NOT NULL,
        "server_name" varchar(255)  NOT NULL,
        "position"    int           NOT NULL DEFAULT 0,
        "tools"       text,
        "prompts"     text,
        "resources"   text,
        CONSTRAINT "PK_group_servers" PRIMARY KEY ("group_id", "server_name"),
        CONSTRAINT "FK_group_servers_group"
          FOREIGN KEY ("group_id") REFERENCES "groups"("id")
          ON DELETE CASCADE
      )
    `);

    // Migrate existing JSON data from groups.servers column
    await queryRunner.query(`
      INSERT INTO "group_servers" ("group_id", "server_name", "position", "tools", "prompts", "resources")
      SELECT
        g.id,
        CASE
          WHEN jsonb_typeof(elem) = 'string' THEN elem #>> '{}'
          ELSE elem->>'name'
        END AS server_name,
        (row_number() OVER (PARTITION BY g.id ORDER BY ordinality) - 1)::int AS position,
        CASE
          WHEN jsonb_typeof(elem) = 'string' THEN NULL
          WHEN elem->>'tools' IS NULL OR elem->>'tools' = 'all' THEN NULL
          ELSE (elem->'tools')::text
        END AS tools,
        CASE
          WHEN jsonb_typeof(elem) = 'string' THEN NULL
          WHEN elem->>'prompts' IS NULL OR elem->>'prompts' = 'all' THEN NULL
          ELSE (elem->'prompts')::text
        END AS prompts,
        CASE
          WHEN jsonb_typeof(elem) = 'string' THEN NULL
          WHEN elem->>'resources' IS NULL OR elem->>'resources' = 'all' THEN NULL
          ELSE (elem->'resources')::text
        END AS resources
      FROM "groups" g
      CROSS JOIN LATERAL jsonb_array_elements(g.servers::jsonb) WITH ORDINALITY AS t(elem, ordinality)
      WHERE g.servers IS NOT NULL AND g.servers::text != '[]'
    `);

    await queryRunner.query(`ALTER TABLE "groups" DROP COLUMN "servers"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "groups" ADD COLUMN "servers" text NOT NULL DEFAULT '[]'`);

    await queryRunner.query(`
      UPDATE "groups" g
      SET servers = COALESCE((
        SELECT json_agg(
          CASE
            WHEN gs.tools IS NULL AND gs.prompts IS NULL AND gs.resources IS NULL
              THEN to_json(gs.server_name::text)
            ELSE json_build_object(
              'name', gs.server_name,
              'tools',     COALESCE(gs.tools::json,     to_json('all'::text)),
              'prompts',   COALESCE(gs.prompts::json,   to_json('all'::text)),
              'resources', COALESCE(gs.resources::json, to_json('all'::text))
            )
          END
          ORDER BY gs.position
        )::text, '[]')
        FROM "group_servers" gs
        WHERE gs.group_id = g.id
      )
    `);

    await queryRunner.query(`DROP TABLE "group_servers"`);
  }
}
