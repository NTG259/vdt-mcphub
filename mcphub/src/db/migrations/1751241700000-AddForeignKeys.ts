import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddForeignKeys1751241700000 implements MigrationInterface {
  name = 'AddForeignKeys1751241700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Step 1: fix type mismatch — cast varchar(36) columns to uuid
    await queryRunner.query(`
      ALTER TABLE "test_sessions"
        ALTER COLUMN "group_id" TYPE uuid USING "group_id"::uuid,
        ALTER COLUMN "sandbox_lease_id" TYPE uuid USING "sandbox_lease_id"::uuid
    `);

    await queryRunner.query(`
      ALTER TABLE "sandbox_leases"
        ALTER COLUMN "test_session_id" TYPE uuid USING "test_session_id"::uuid
    `);

    // Step 2: add FK constraints

    // owner references — nullable, SET NULL on delete so records survive user deletion
    await queryRunner.query(`
      ALTER TABLE "servers"
        ADD CONSTRAINT "FK_servers_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("username")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);

    await queryRunner.query(`
      ALTER TABLE "groups"
        ADD CONSTRAINT "FK_groups_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("username")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);

    await queryRunner.query(`
      ALTER TABLE "bearer_keys"
        ADD CONSTRAINT "FK_bearer_keys_owner"
        FOREIGN KEY ("owner") REFERENCES "users"("username")
        ON DELETE SET NULL ON UPDATE CASCADE
    `);

    // uuid references — CASCADE on delete
    await queryRunner.query(`
      ALTER TABLE "test_sessions"
        ADD CONSTRAINT "FK_test_sessions_group_id"
        FOREIGN KEY ("group_id") REFERENCES "groups"("id")
        ON DELETE CASCADE
    `);

    await queryRunner.query(`
      ALTER TABLE "test_sessions"
        ADD CONSTRAINT "FK_test_sessions_sandbox_lease_id"
        FOREIGN KEY ("sandbox_lease_id") REFERENCES "sandbox_leases"("id")
        ON DELETE SET NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "sandbox_leases"
        ADD CONSTRAINT "FK_sandbox_leases_test_session_id"
        FOREIGN KEY ("test_session_id") REFERENCES "test_sessions"("id")
        ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sandbox_leases" DROP CONSTRAINT IF EXISTS "FK_sandbox_leases_test_session_id"`);
    await queryRunner.query(`ALTER TABLE "test_sessions" DROP CONSTRAINT IF EXISTS "FK_test_sessions_sandbox_lease_id"`);
    await queryRunner.query(`ALTER TABLE "test_sessions" DROP CONSTRAINT IF EXISTS "FK_test_sessions_group_id"`);
    await queryRunner.query(`ALTER TABLE "bearer_keys" DROP CONSTRAINT IF EXISTS "FK_bearer_keys_owner"`);
    await queryRunner.query(`ALTER TABLE "groups" DROP CONSTRAINT IF EXISTS "FK_groups_owner"`);
    await queryRunner.query(`ALTER TABLE "servers" DROP CONSTRAINT IF EXISTS "FK_servers_owner"`);

    // revert uuid columns back to varchar(36)
    await queryRunner.query(`
      ALTER TABLE "sandbox_leases"
        ALTER COLUMN "test_session_id" TYPE character varying(36) USING "test_session_id"::text
    `);

    await queryRunner.query(`
      ALTER TABLE "test_sessions"
        ALTER COLUMN "sandbox_lease_id" TYPE character varying(36) USING "sandbox_lease_id"::text,
        ALTER COLUMN "group_id" TYPE character varying(36) USING "group_id"::text
    `);
  }
}
