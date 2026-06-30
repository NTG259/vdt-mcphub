import { MigrationInterface, QueryRunner } from 'typeorm';

export class GroupServerFk1751242100000 implements MigrationInterface {
  name = 'GroupServerFk1751242100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // servers.name is already UNIQUE NOT NULL — safe to use as FK target.
    // ON DELETE CASCADE: deleting a server auto-removes its group_servers rows.
    // ON UPDATE CASCADE: renaming a server auto-updates group_servers.server_name.
    await queryRunner.query(`
      ALTER TABLE "group_servers"
        ADD CONSTRAINT "FK_group_servers_server"
        FOREIGN KEY ("server_name") REFERENCES "servers"("name")
        ON DELETE CASCADE
        ON UPDATE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "group_servers"
        DROP CONSTRAINT "FK_group_servers_server"
    `);
  }
}
