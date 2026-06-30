import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1751241600000 implements MigrationInterface {
  name = 'InitialSchema1751241600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "username" character varying(255) NOT NULL,
        "password" character varying(255) NOT NULL,
        "isAdmin" boolean NOT NULL DEFAULT false,
        "email" character varying(255),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_username" UNIQUE ("username"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "servers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "type" character varying(50),
        "description" text,
        "url" text,
        "command" character varying(500),
        "args" text,
        "env" text,
        "headers" text,
        "enabled" boolean NOT NULL DEFAULT true,
        "owner" character varying(255),
        "visibility" character varying(16) NOT NULL DEFAULT 'private',
        "enableKeepAlive" boolean NOT NULL DEFAULT false,
        "keepAliveInterval" integer,
        "tools" text,
        "prompts" text,
        "resources" text,
        "options" text,
        "oauth" text,
        "proxy" text,
        "openapi" text,
        "passthroughHeaders" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_servers_name" UNIQUE ("name"),
        CONSTRAINT "PK_servers" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "groups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "description" text,
        "servers" text NOT NULL,
        "owner" character varying(255),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_groups" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "system_config" (
        "id" character varying(50) NOT NULL DEFAULT 'default',
        "routing" text,
        "install" text,
        "toolResultCompression" text,
        "nameSeparator" character varying(10),
        "oauthServer" text,
        "enableSessionRebuild" boolean,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_system_config" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_configs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "username" character varying(255) NOT NULL,
        "routing" text,
        "additionalConfig" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_user_configs_username" UNIQUE ("username"),
        CONSTRAINT "PK_user_configs" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "bearer_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(100) NOT NULL,
        "token" character varying(512) NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "kind" character varying(20) NOT NULL DEFAULT 'system',
        "owner" character varying(255),
        "accessType" character varying(20) NOT NULL DEFAULT 'all',
        "allowedGroups" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_bearer_keys" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "activities" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "timestamp" TIMESTAMP NOT NULL DEFAULT now(),
        "server" character varying(255) NOT NULL,
        "tool" character varying(255) NOT NULL,
        "duration" integer NOT NULL,
        "status" character varying(20) NOT NULL,
        "input" text,
        "output" text,
        "group_name" character varying(255),
        "username" character varying(255),
        "key_id" character varying(255),
        "key_name" character varying(255),
        "source_ip" character varying(255),
        "error_message" text,
        CONSTRAINT "PK_activities" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_server" ON "activities" ("server")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_tool" ON "activities" ("tool")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_status" ON "activities" ("status")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_group_name" ON "activities" ("group_name")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_username" ON "activities" ("username")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_key_id" ON "activities" ("key_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_activities_timestamp" ON "activities" ("timestamp")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "builtin_prompts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "title" character varying(255),
        "description" text,
        "template" text NOT NULL,
        "arguments" text,
        "enabled" boolean NOT NULL DEFAULT true,
        "type" character varying(32),
        "resources" text,
        "tags" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_builtin_prompts_name" UNIQUE ("name"),
        CONSTRAINT "PK_builtin_prompts" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "builtin_resources" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "uri" character varying(1024) NOT NULL,
        "name" character varying(255),
        "description" text,
        "mimeType" character varying(255),
        "content" text NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "type" character varying(32) NOT NULL DEFAULT 'static',
        "sensitive" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_builtin_resources_uri" UNIQUE ("uri"),
        CONSTRAINT "PK_builtin_resources" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "sandbox_leases" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "provider" character varying(32) NOT NULL DEFAULT 'lxd',
        "container_name" character varying(255) NOT NULL,
        "status" character varying(32) NOT NULL DEFAULT 'available',
        "test_session_id" character varying(36),
        "leased_at" TIMESTAMP,
        "expires_at" TIMESTAMP,
        "last_reset_at" TIMESTAMP,
        "error_message" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_sandbox_leases_container_name" UNIQUE ("container_name"),
        CONSTRAINT "PK_sandbox_leases" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_sandbox_leases_status" ON "sandbox_leases" ("status")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_sandbox_leases_test_session_id" ON "sandbox_leases" ("test_session_id")`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "test_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "model_id" character varying(255) NOT NULL,
        "skill_name" character varying(255) NOT NULL,
        "group_id" character varying(36) NOT NULL,
        "sandbox_lease_id" character varying(36),
        "sandbox_provider" character varying(32),
        "status" character varying(32) NOT NULL DEFAULT 'queued',
        "logs" text,
        "result" text,
        "tool_calls" text,
        "started_at" TIMESTAMP,
        "finished_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_test_sessions" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_sessions_status" ON "test_sessions" ("status")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_test_sessions_group_id" ON "test_sessions" ("group_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "test_sessions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sandbox_leases"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "builtin_resources"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "builtin_prompts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "activities"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "bearer_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_configs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "system_config"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "groups"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "servers"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
  }
}
