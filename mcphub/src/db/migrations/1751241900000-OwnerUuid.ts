import { MigrationInterface, QueryRunner } from 'typeorm';

export class OwnerUuid1751241900000 implements MigrationInterface {
  name = 'OwnerUuid1751241900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Drop existing username-based FK constraints
    await queryRunner.query(`ALTER TABLE "servers"     DROP CONSTRAINT IF EXISTS "FK_servers_owner"`);
    await queryRunner.query(`ALTER TABLE "groups"      DROP CONSTRAINT IF EXISTS "FK_groups_owner"`);
    await queryRunner.query(`ALTER TABLE "bearer_keys" DROP CONSTRAINT IF EXISTS "FK_bearer_keys_owner"`);

    // servers: convert owner varchar(255) → uuid via users lookup
    await queryRunner.query(`ALTER TABLE "servers" ADD COLUMN "owner_id" uuid`);
    await queryRunner.query(`
      UPDATE "servers" s
      SET owner_id = u.id
      FROM "users" u
      WHERE u.username = s.owner
    `);
    await queryRunner.query(`ALTER TABLE "servers" DROP COLUMN "owner"`);
    await queryRunner.query(`ALTER TABLE "servers" RENAME COLUMN "owner_id" TO "owner"`);

    // groups: same
    await queryRunner.query(`ALTER TABLE "groups" ADD COLUMN "owner_id" uuid`);
    await queryRunner.query(`
      UPDATE "groups" g
      SET owner_id = u.id
      FROM "users" u
      WHERE u.username = g.owner
    `);
    await queryRunner.query(`ALTER TABLE "groups" DROP COLUMN "owner"`);
    await queryRunner.query(`ALTER TABLE "groups" RENAME COLUMN "owner_id" TO "owner"`);

    // bearer_keys: same
    await queryRunner.query(`ALTER TABLE "bearer_keys" ADD COLUMN "owner_id" uuid`);
    await queryRunner.query(`
      UPDATE "bearer_keys" bk
      SET owner_id = u.id
      FROM "users" u
      WHERE u.username = bk.owner
    `);
    await queryRunner.query(`ALTER TABLE "bearer_keys" DROP COLUMN "owner"`);
    await queryRunner.query(`ALTER TABLE "bearer_keys" RENAME COLUMN "owner_id" TO "owner"`);

    // Add new UUID-based FK constraints
    await queryRunner.query(`
      ALTER TABLE "servers"
        ADD CONSTRAINT "FK_servers_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "groups"
        ADD CONSTRAINT "FK_groups_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "bearer_keys"
        ADD CONSTRAINT "FK_bearer_keys_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "servers"     DROP CONSTRAINT IF EXISTS "FK_servers_owner"`);
    await queryRunner.query(`ALTER TABLE "groups"      DROP CONSTRAINT IF EXISTS "FK_groups_owner"`);
    await queryRunner.query(`ALTER TABLE "bearer_keys" DROP CONSTRAINT IF EXISTS "FK_bearer_keys_owner"`);

    // Revert: uuid → varchar(255) username
    for (const table of ['servers', 'groups', 'bearer_keys']) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN "owner_name" character varying(255)`);
      await queryRunner.query(`
        UPDATE "${table}" t
        SET owner_name = u.username
        FROM "users" u
        WHERE u.id = t.owner
      `);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "owner"`);
      await queryRunner.query(`ALTER TABLE "${table}" RENAME COLUMN "owner_name" TO "owner"`);
    }

    await queryRunner.query(`ALTER TABLE "servers"     ADD CONSTRAINT "FK_servers_owner"     FOREIGN KEY ("owner") REFERENCES "users"("username") ON DELETE SET NULL ON UPDATE CASCADE`);
    await queryRunner.query(`ALTER TABLE "groups"      ADD CONSTRAINT "FK_groups_owner"      FOREIGN KEY ("owner") REFERENCES "users"("username") ON DELETE SET NULL ON UPDATE CASCADE`);
    await queryRunner.query(`ALTER TABLE "bearer_keys" ADD CONSTRAINT "FK_bearer_keys_owner" FOREIGN KEY ("owner") REFERENCES "users"("username") ON DELETE SET NULL ON UPDATE CASCADE`);
  }
}
