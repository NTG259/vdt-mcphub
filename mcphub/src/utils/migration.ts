import bcrypt from 'bcryptjs';
import { loadOriginalSettings } from '../config/index.js';
import { initializeDatabase } from '../db/connection.js';
import { setDaoFactory } from '../dao/DaoFactory.js';
import { DatabaseDaoFactory } from '../dao/DatabaseDaoFactory.js';
import { UserRepository } from '../db/repositories/UserRepository.js';
import { ServerRepository } from '../db/repositories/ServerRepository.js';
import { GroupRepository } from '../db/repositories/GroupRepository.js';
import { SystemConfigRepository } from '../db/repositories/SystemConfigRepository.js';
import { UserConfigRepository } from '../db/repositories/UserConfigRepository.js';
import { BearerKeyRepository } from '../db/repositories/BearerKeyRepository.js';
import { BuiltinPromptRepository } from '../db/repositories/BuiltinPromptRepository.js';
import { BuiltinResourceRepository } from '../db/repositories/BuiltinResourceRepository.js';

/**
 * Migrate from file-based configuration to database
 */
export async function migrateToDatabase(): Promise<boolean> {
  try {
    console.log('Starting migration from file to database...');

    // Initialize database connection
    await initializeDatabase();
    console.log('Database connection established');

    // Load current settings from file
    const settings = loadOriginalSettings();
    console.log('Loaded settings from file');

    // Create repositories
    const userRepo = new UserRepository();
    const serverRepo = new ServerRepository();
    const groupRepo = new GroupRepository();
    const systemConfigRepo = new SystemConfigRepository();
    const userConfigRepo = new UserConfigRepository();
    const bearerKeyRepo = new BearerKeyRepository();
    const builtinPromptRepo = new BuiltinPromptRepository();
    const builtinResourceRepo = new BuiltinResourceRepository();

    // Migrate users and build username→UUID map for owner FK resolution
    const usernameToId: Record<string, string> = {};
    if (settings.users && settings.users.length > 0) {
      console.log(`Migrating ${settings.users.length} users...`);
      for (const user of settings.users) {
        const exists = await userRepo.exists(user.username);
        if (!exists) {
          // For admin user, prefer ADMIN_PASSWORD from env over the pre-hashed
          // password in mcp_settings.json (which may not match the desired password).
          const envPassword = user.username === 'admin' ? process.env.ADMIN_PASSWORD : undefined;
          const password = envPassword
            ? await bcrypt.hash(envPassword, 10)
            : user.password;
          const created = await userRepo.create({
            username: user.username,
            password,
            isAdmin: user.isAdmin || false,
            email: user.email ?? null,
          });
          usernameToId[user.username] = created.id;
          console.log(`  - Created user: ${user.username}`);
        } else {
          const existing = await userRepo.findByUsername(user.username);
          if (existing) usernameToId[user.username] = existing.id;
          console.log(`  - User already exists: ${user.username}`);
        }
      }
    }

    // Resolve a username-based owner to the DB UUID; returns undefined if not found.
    const resolveOwner = (owner: string | undefined): string | undefined => {
      if (!owner) return undefined;
      return usernameToId[owner] ?? undefined;
    };

    // Migrate servers
    if (settings.mcpServers) {
      const serverNames = Object.keys(settings.mcpServers);
      console.log(`Migrating ${serverNames.length} servers...`);
      for (const [name, config] of Object.entries(settings.mcpServers)) {
        const exists = await serverRepo.exists(name);
        if (!exists) {
          await serverRepo.create({
            name,
            type: config.type,
            description: config.description,
            url: config.url,
            command: config.command,
            args: config.args,
            env: config.env,
            headers: config.headers,
            enabled: config.enabled !== undefined ? config.enabled : true,
            owner: resolveOwner(config.owner),
            visibility: config.visibility ?? 'private',
            enableKeepAlive: config.enableKeepAlive,
            keepAliveInterval: config.keepAliveInterval,
            tools: config.tools,
            prompts: config.prompts,
            resources: config.resources,
            options: config.options,
            oauth: config.oauth,
            openapi: config.openapi,
            passthroughHeaders: config.passthroughHeaders,
          });
          console.log(`  - Created server: ${name}`);
        } else {
          console.log(`  - Server already exists: ${name}`);
        }
      }
    }

    // Migrate groups
    if (settings.groups && settings.groups.length > 0) {
      console.log(`Migrating ${settings.groups.length} groups...`);
      for (const group of settings.groups) {
        const exists = await groupRepo.existsByName(group.name);
        if (!exists) {
          const rawServers = Array.isArray(group.servers) ? group.servers : [];
          await groupRepo.create(
            { name: group.name, description: group.description, owner: resolveOwner(group.owner) },
            rawServers.map((s: any, idx: number) => ({
              serverName: typeof s === 'string' ? s : s.name,
              position: idx,
              tools: typeof s === 'string' || !s.tools || s.tools === 'all' ? null : s.tools,
              prompts: typeof s === 'string' || !s.prompts || s.prompts === 'all' ? null : s.prompts,
              resources: typeof s === 'string' || !s.resources || s.resources === 'all' ? null : s.resources,
            })),
          );
          console.log(`  - Created group: ${group.name}`);
        } else {
          console.log(`  - Group already exists: ${group.name}`);
        }
      }
    }

    // Migrate system config — only seed from JSON while the DB config is still
    // untouched (empty routing/install), so a re-run after live dashboard edits
    // can't clobber them. This lets this function be called on every boot.
    if (settings.systemConfig) {
      const currentSystemConfig = await systemConfigRepo.get();
      const isUnmigrated =
        Object.keys(currentSystemConfig.routing || {}).length === 0 &&
        Object.keys(currentSystemConfig.install || {}).length === 0;

      if (isUnmigrated) {
        console.log('Migrating system configuration...');
        const systemConfig = {
          routing: settings.systemConfig.routing || {},
          install: settings.systemConfig.install || {},
          toolResultCompression: settings.systemConfig.toolResultCompression || {},
          nameSeparator: settings.systemConfig.nameSeparator,
          oauthServer: settings.systemConfig.oauthServer || {},
          enableSessionRebuild: settings.systemConfig.enableSessionRebuild,
        };
        await systemConfigRepo.update(systemConfig);
        console.log('  - System configuration updated');
      } else {
        console.log('System configuration already migrated/configured, skipping');
      }
    }

    // Migrate bearer auth keys
    console.log('Migrating bearer authentication keys...');

    // Prefer explicit bearerKeys if present in settings
    if (Array.isArray(settings.bearerKeys) && settings.bearerKeys.length > 0) {
      const existingKeyNames = new Set((await bearerKeyRepo.findAll()).map((k) => k.name));
      for (const key of settings.bearerKeys) {
        if (existingKeyNames.has(key.name)) {
          console.log(`  - Bearer key already exists: ${key.name}`);
          continue;
        }
        await bearerKeyRepo.create({
          name: key.name,
          token: key.token,
          enabled: key.enabled,
          kind: key.kind ?? 'system',
          owner: resolveOwner(key.owner),
          accessType: key.accessType,
          allowedGroups: key.allowedGroups ?? [],
        } as any);
        console.log(`  - Migrated bearer key: ${key.name} (${key.id ?? 'no-id'})`);
      }
    } else if (settings.systemConfig?.routing) {
      // Fallback to legacy routing.enableBearerAuth / bearerAuthKey
      const routing = settings.systemConfig.routing as any;
      const enableBearerAuth: boolean = !!routing.enableBearerAuth;
      const rawKey: string = (routing.bearerAuthKey || '').trim();

      // Migration rules:
      // 1) enable=false, key empty   -> no keys
      // 2) enable=false, key present -> one disabled key (name=default)
      // 3) enable=true, key present  -> one enabled key (name=default)
      // 4) enable=true, key empty    -> no keys
      const defaultKeyExists = (await bearerKeyRepo.findAll()).some((k) => k.name === 'default');
      if (rawKey && !defaultKeyExists) {
        await bearerKeyRepo.create({
          name: 'default',
          token: rawKey,
          enabled: enableBearerAuth,
          kind: 'system',
          accessType: 'all',
          allowedGroups: [],
        } as any);
        console.log(
          `  - Migrated legacy bearer auth config to key: default (enabled=${enableBearerAuth})`,
        );
      } else if (defaultKeyExists) {
        console.log('  - Bearer key "default" already exists, skipping legacy bearer key migration');
      } else {
        console.log('  - No legacy bearer auth key found, skipping bearer key migration');
      }
    } else {
      console.log('  - No bearer auth configuration found, skipping bearer key migration');
    }

    // Migrate user configs
    if (settings.userConfigs) {
      const usernames = Object.keys(settings.userConfigs);
      console.log(`Migrating ${usernames.length} user configurations...`);
      for (const [username, config] of Object.entries(settings.userConfigs)) {
        const userConfig = {
          routing: config.routing || {},
          additionalConfig: config,
        };
        await userConfigRepo.update(username, userConfig);
        console.log(`  - Updated configuration for user: ${username}`);
      }
    }

    // Migrate built-in prompts
    if (settings.prompts && settings.prompts.length > 0) {
      console.log(`Migrating ${settings.prompts.length} built-in prompts...`);
      for (const prompt of settings.prompts) {
        const exists = await builtinPromptRepo.findByName(prompt.name);
        if (!exists) {
          await builtinPromptRepo.create({
            name: prompt.name,
            title: prompt.title,
            description: prompt.description,
            template: prompt.template,
            arguments: prompt.arguments,
            enabled: prompt.enabled !== false,
            type: (prompt as any).type,
            resources: (prompt as any).resources,
            tags: (prompt as any).tags,
          } as any);
          console.log(`  - Created built-in prompt: ${prompt.name}`);
        } else {
          console.log(`  - Built-in prompt already exists: ${prompt.name}`);
        }
      }
    }

    // Migrate built-in resources
    if (settings.resources && settings.resources.length > 0) {
      console.log(`Migrating ${settings.resources.length} built-in resources...`);
      for (const resource of settings.resources) {
        const exists = await builtinResourceRepo.findByUri(resource.uri);
        if (!exists) {
          await builtinResourceRepo.create({
            uri: resource.uri,
            name: resource.name,
            description: resource.description,
            mimeType: resource.mimeType,
            content: resource.content,
            enabled: resource.enabled !== false,
            type: (resource as any).type ?? 'static',
            sensitive: (resource as any).sensitive ?? false,
          } as any);
          console.log(`  - Created built-in resource: ${resource.uri}`);
        } else {
          console.log(`  - Built-in resource already exists: ${resource.uri}`);
        }
      }
    }

    console.log('✅ Migration completed successfully');
    return true;
  } catch (error) {
    console.error('❌ Migration failed:', error);
    return false;
  }
}

/**
 * Initialize database mode
 * This function should be called during application startup when USE_DB=true
 */
export async function initializeDatabaseMode(): Promise<boolean> {
  try {
    console.log('Initializing database mode...');

    // Initialize database connection
    await initializeDatabase();
    console.log('Database connection established');

    // Switch to database factory
    setDaoFactory(DatabaseDaoFactory.getInstance());
    console.log('Switched to database-backed DAO implementations');

    // Run the JSON→DB migration on every boot, not just when the DB has no users yet.
    // Each domain inside migrateToDatabase() checks its own "already migrated" condition
    // (per-row exists checks, or an empty-config check for system config), so calling it
    // repeatedly is safe and backfills any domain that was missed — e.g. a DB seeded with
    // users out-of-band before servers/groups/prompts were ever migrated.
    const migrated = await migrateToDatabase();
    if (!migrated) {
      throw new Error('Migration failed');
    }

    // One-time migration for legacy bearer auth config stored inside DB routing settings
    // (from an older DB-mode release that predates the bearerKeys table). If bearerKeys
    // table already has data — including from the JSON migration above — do nothing.
    const bearerKeyRepo = new BearerKeyRepository();
    const systemConfigRepo = new SystemConfigRepository();

    const bearerKeyCount = await bearerKeyRepo.count();
    if (bearerKeyCount > 0) {
      console.log(
        `Bearer keys table already contains ${bearerKeyCount} keys, skipping legacy bearer auth migration`,
      );
    } else {
      const systemConfig = await systemConfigRepo.get();
      const routing = (systemConfig as any)?.routing || {};
      const enableBearerAuth: boolean = !!routing.enableBearerAuth;
      const rawKey: string = (routing.bearerAuthKey || '').trim();

      if (rawKey) {
        await bearerKeyRepo.create({
          name: 'default',
          token: rawKey,
          enabled: enableBearerAuth,
          kind: 'system',
          accessType: 'all',
          allowedGroups: [],
        } as any);
        console.log(
          `  - Migrated legacy DB routing bearer auth config to key: default (enabled=${enableBearerAuth})`,
        );
      } else {
        console.log('No legacy DB routing bearer auth key found, skipping bearer key migration');
      }
    }

    console.log('✅ Database mode initialized successfully');
    return true;
  } catch (error) {
    console.error('❌ Failed to initialize database mode:', error);
    return false;
  }
}

/**
 * CLI tool for migration
 */
export async function runMigrationCli(): Promise<void> {
  console.log('MCPHub Configuration Migration Tool');
  console.log('====================================\n');

  const success = await migrateToDatabase();

  if (success) {
    console.log('\n✅ Migration completed successfully!');
    console.log('You can now set USE_DB=true to use database-backed configuration');
    process.exit(0);
  } else {
    console.log('\n❌ Migration failed!');
    process.exit(1);
  }
}
